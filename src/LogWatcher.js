const fs = require('fs');
const EventEmitter = require('events');
const path = require('path');

class LogWatcher extends EventEmitter {
    constructor(filePath) {
        super();
        this.filePath = filePath;
        this.watcher = null;
        this.isWatching = false;
        this.lastSize = 0;
        this.lastInode = null;
        this.checkInterval = null;
        this.retryInterval = 5000; // 5 seconds
        this.maxRetries = 10;
        this.retryCount = 0;
    }

    start() {
        if (this.isWatching) {
            return;
        }

        this.isWatching = true;
        this.retryCount = 0;
        this.initializeWatcher();
    }

    stop() {
        this.isWatching = false;
        
        if (this.watcher) {
            this.watcher.close();
            this.watcher = null;
        }

        if (this.checkInterval) {
            clearInterval(this.checkInterval);
            this.checkInterval = null;
        }
    }

    initializeWatcher() {
        try {
            // Get initial file stats
            this.updateFileStats();

            // Set up file watcher
            this.watcher = fs.watch(this.filePath, { persistent: true }, (eventType, filename) => {
                if (eventType === 'change') {
                    this.handleFileChange();
                } else if (eventType === 'rename') {
                    // File might have been rotated
                    this.handleFileRotation();
                }
            });

            // Set up periodic checks for file changes (backup mechanism)
            this.checkInterval = setInterval(() => {
                this.checkForChanges();
            }, 1000);

            console.log(`Started watching log file: ${this.filePath}`);

        } catch (error) {
            console.error(`Error initializing watcher for ${this.filePath}:`, error);
            this.handleError(error);
        }
    }

    updateFileStats() {
        try {
            const stats = fs.statSync(this.filePath);
            this.lastSize = stats.size;
            this.lastInode = stats.ino;
        } catch (error) {
            console.error('Error getting file stats:', error);
        }
    }

    handleFileChange() {
        try {
            const stats = fs.statSync(this.filePath);
            
            // Check if file size increased (new content added)
            if (stats.size > this.lastSize) {
                this.readNewContent();
            } else if (stats.size < this.lastSize) {
                // File was truncated (possibly rotated)
                this.handleFileRotation();
            }
            
            this.lastSize = stats.size;
            this.lastInode = stats.ino;
            
        } catch (error) {
            console.error('Error handling file change:', error);
            this.handleError(error);
        }
    }

    handleFileRotation() {
        console.log(`File rotation detected for: ${this.filePath}`);
        
        // Wait a bit for the new file to be created
        setTimeout(() => {
            try {
                const stats = fs.statSync(this.filePath);
                this.lastSize = stats.size;
                this.lastInode = stats.ino;
                console.log(`File rotation completed, new size: ${this.lastSize}`);
            } catch (error) {
                console.error('Error after file rotation:', error);
            }
        }, 1000);
    }

    readNewContent() {
        try {
            const stream = fs.createReadStream(this.filePath, {
                start: this.lastSize,
                encoding: 'utf8'
            });

            let buffer = '';
            
            stream.on('data', (chunk) => {
                buffer += chunk;
            });

            stream.on('end', () => {
                if (buffer.trim()) {
                    const newLines = buffer.split('\n').filter(line => line.trim() !== '');
                    if (newLines.length > 0) {
                        this.emit('newLines', newLines);
                    }
                }
            });

            stream.on('error', (error) => {
                console.error('Error reading new content:', error);
                this.handleError(error);
            });

        } catch (error) {
            console.error('Error creating read stream:', error);
            this.handleError(error);
        }
    }

    checkForChanges() {
        if (!this.isWatching) return;

        try {
            const stats = fs.statSync(this.filePath);
            
            if (stats.ino !== this.lastInode) {
                // File was replaced (rotation)
                this.handleFileRotation();
            } else if (stats.size > this.lastSize) {
                // New content detected
                this.readNewContent();
                this.lastSize = stats.size;
            }
            
        } catch (error) {
            // File might not exist temporarily during rotation
            if (error.code !== 'ENOENT') {
                console.error('Error in periodic check:', error);
            }
        }
    }

    handleError(error) {
        this.emit('error', error);
        
        if (this.retryCount < this.maxRetries) {
            this.retryCount++;
            console.log(`Retrying watcher initialization (${this.retryCount}/${this.maxRetries})...`);
            
            setTimeout(() => {
                if (this.isWatching) {
                    this.stop();
                    this.initializeWatcher();
                }
            }, this.retryInterval);
        } else {
            console.error('Max retries reached, stopping watcher');
            this.stop();
        }
    }
}

module.exports = LogWatcher;
