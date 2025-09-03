const EventEmitter = require('events');
const LogWatcher = require('./LogWatcher');

class LogManager extends EventEmitter {
    constructor() {
        super();
        this.logWatcher = null;
        this.logFile = null;
        this.logs = [];
        this.totalLines = 0;
        this.maxLines = 1000; // Keep last 1000 lines in memory
    }

    setLogFile(filePath) {
        if (this.logWatcher) {
            this.logWatcher.stop();
        }

        this.logFile = filePath;
        this.logs = [];
        this.totalLines = 0;

        // Initialize log watcher
        this.logWatcher = new LogWatcher(filePath);
        
        // Load existing logs
        this.loadExistingLogs();
        
        // Start watching for new logs
        this.logWatcher.on('newLines', (newLines) => {
            this.addNewLogs(newLines);
        });

        this.logWatcher.on('error', (error) => {
            console.error('LogWatcher error:', error);
            this.emit('error', error);
        });

        this.logWatcher.start();
    }

    loadExistingLogs() {
        try {
            const fs = require('fs');
            if (fs.existsSync(this.logFile)) {
                const content = fs.readFileSync(this.logFile, 'utf8');
                const lines = content.split('\n').filter(line => line.trim() !== '');
                
                this.logs = lines.slice(-this.maxLines);
                this.totalLines = lines.length;
                
                console.log(`Loaded ${this.logs.length} existing log lines`);
            }
        } catch (error) {
            console.error('Error loading existing logs:', error);
        }
    }

   +
        // Emit new logs event
        this.emit('newLogs', validLines);
    }

    getLatestLogs(count = 10) {
        return this.logs.slice(-count);
    }

    getTotalLines() {
        return this.totalLines;
    }

    getLogFile() {
        return this.logFile;
    }

    stop() {
        if (this.logWatcher) {
            this.logWatcher.stop();
        }
    }
}

module.exports = LogManager;
