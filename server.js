const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');

// Create Express app and HTTP server
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Store connected WebSocket clients
let connectedClients = [];

// Current log file being monitored
let currentLogFile = 'test/sample.log';

// Efficient function to read only the last N lines from a file
function readLastNLines(filePath, n = 10) {
    try {
        const stats = fs.statSync(filePath);
        const fileSize = stats.size;
        
        if (fileSize === 0) return [];
        
        // Estimate: average line is ~80 characters
        const estimatedLineLength = 80;
        const estimatedLines = Math.ceil(fileSize / estimatedLineLength);
        
        // If file is small, just read it all
        if (estimatedLines <= n) {
            const content = fs.readFileSync(filePath, 'utf8');
            return content.split('\n').filter(line => line.trim()).slice(-n);
        }
        
        // For large files, read from end in chunks
        const fd = fs.openSync(filePath, 'r');
        const bufferSize = Math.min(fileSize, estimatedLineLength * n * 3); // Read 3x more than needed
        const startPosition = Math.max(0, fileSize - bufferSize);
        
        const buffer = Buffer.alloc(fileSize - startPosition);
        fs.readSync(fd, buffer, 0, buffer.length, startPosition);
        fs.closeSync(fd);
        
        const content = buffer.toString('utf8');
        const lines = content.split('\n').filter(line => line.trim());
        
        return lines.slice(-n);
    } catch (error) {
        console.error('Error reading file:', error.message);
        return [];
    }
}

// Function to broadcast log updates to all connected clients
function broadcastLogUpdate(newLines) {
    if (connectedClients.length === 0) return;
    
    const updateMessage = {
        type: 'update',
        logs: newLines,
        timestamp: new Date().toISOString()
    };
    
    console.log('📤 Broadcasting update to', connectedClients.length, 'clients:', newLines.length, 'new lines');
    
    connectedClients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(updateMessage));
        }
    });
}

// Function to broadcast file change notifications
function broadcastFileChange(filePath) {
    if (connectedClients.length === 0) return;
    
    const fileChangeMessage = {
        type: 'fileChanged',
        filePath: filePath,
        timestamp: new Date().toISOString()
    };
    
    console.log('📁 Broadcasting file change to', connectedClients.length, 'clients');
    
    connectedClients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(fileChangeMessage));
        }
    });
}

// Function to change the log file being monitored
function changeLogFile(filePath) {
    try {
        // Validate file path
        if (!fs.existsSync(filePath)) {
            throw new Error(`File ${filePath} does not exist`);
        }
        
        // Check if file is readable
        fs.accessSync(filePath, fs.constants.R_OK);
        
        console.log(`📁 Changing log file from ${currentLogFile} to ${filePath}`);
        
        // Update current log file
        currentLogFile = filePath;
        
        // Reset monitoring state
        lastLineCount = 0;
        lastFileSize = 0;
        
        // Broadcast file change to all clients
        broadcastFileChange(filePath);
        
        return true;
    } catch (error) {
        console.error('❌ Error changing log file:', error.message);
        return false;
    }
}

// WebSocket connection handling
wss.on('connection', (ws) => {
    console.log('🔌 New WebSocket client connected');
    connectedClients.push(ws);
    
    // Send initial log data (last 20 lines)
    try {
        const displayLines = readLastNLines(currentLogFile, 20);
        const stats = fs.statSync(currentLogFile);
        const estimatedTotalLines = Math.ceil(stats.size / 80);
        
        const initialMessage = {
            type: 'initial',
            logs: displayLines,
            totalLines: estimatedTotalLines,
            currentFile: currentLogFile,
            serverInfo: {
                version: '1.0.0',
                features: ['real-time', 'efficient-reading', 'websocket']
            }
        };
        
        console.log(`📤 Sending initial data: ${displayLines.length} lines from ${currentLogFile}`);
        ws.send(JSON.stringify(initialMessage));
        
    } catch (error) {
        console.error('❌ Error reading log file for initial data:', error);
        ws.send(JSON.stringify({
            type: 'initial',
            logs: [`Error reading log file: ${error.message}`],
            totalLines: 0,
            currentFile: currentLogFile,
            error: error.message
        }));
    }
    
    // Handle WebSocket messages from client
    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            
            if (data.type === 'changeLogFile') {
                console.log('📁 Client requested log file change to:', data.filePath);
                
                const success = changeLogFile(data.filePath);
                
                // Send response back to client
                const response = {
                    type: 'fileChangeResponse',
                    success: success,
                    filePath: data.filePath,
                    message: success ? 'Log file changed successfully' : 'Failed to change log file',
                    timestamp: new Date().toISOString()
                };
                
                ws.send(JSON.stringify(response));
            } else if (data.type === 'ping') {
                // Handle heartbeat ping
                console.log('💓 Received ping from client');
                ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
            }
        } catch (error) {
            console.error('❌ Error processing WebSocket message:', error);
        }
    });
    
    // Handle client disconnection
    ws.on('close', () => {
        console.log('🔌 WebSocket client disconnected');
        connectedClients = connectedClients.filter(client => client !== ws);
    });
    
    // Handle WebSocket errors
    ws.on('error', (error) => {
        console.error('❌ WebSocket error:', error);
        // Don't immediately remove client on error, let it try to recover
        console.log('⚠️ WebSocket error occurred, but keeping connection alive');
    });
});

// File monitoring variables
let lastLineCount = 0;
let lastFileSize = 0;

// Monitor log file for changes every 500ms
setInterval(() => {
    try {
        // Check if file exists first
        if (!fs.existsSync(currentLogFile)) {
            console.log('📁 Log file does not exist yet, waiting...');
            return;
        }
        
        const stats = fs.statSync(currentLogFile);
        
        // Only process if file size actually changed
        if (stats.size !== lastFileSize) {
            try {
                // Estimate current total lines
                const estimatedCurrentLines = Math.ceil(stats.size / 80);
                
                console.log(`📊 File size: ${stats.size}, Estimated lines: ${estimatedCurrentLines}, Last count: ${lastLineCount}`);
                
                if (estimatedCurrentLines > lastLineCount) {
                    // New lines added - calculate how many new lines
                    const newLineCount = estimatedCurrentLines - lastLineCount;
                    
                    // Read only the new lines efficiently
                    const allCurrentLines = readLastNLines(currentLogFile, estimatedCurrentLines);
                    const newLines = allCurrentLines.slice(-newLineCount);
                    
                    console.log(`📝 Found ${newLines.length} new lines (estimated total: ${estimatedCurrentLines})`);
                    
                    if (newLines.length > 0) {
                        broadcastLogUpdate(newLines);
                    }
                    
                    lastLineCount = estimatedCurrentLines;
                } else if (lastLineCount === 0) {
                    // First time initialization
                    lastLineCount = estimatedCurrentLines;
                    console.log(`📊 First time initialization: ${lastLineCount} lines`);
                }
                
                lastFileSize = stats.size;
            } catch (readError) {
                console.error('❌ Error reading log file content:', readError.message);
                // Don't crash, just log the error
            }
        }
    } catch (error) {
        // Log file might not exist yet
        console.error('❌ Error monitoring log file:', error.message);
        // Don't crash, just log the error
    }
}, 500);

// Start server
const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`✅ Log monitoring server running on http://localhost:${PORT}`);
    console.log(`🔌 WebSocket server running on ws://localhost:${PORT}`);
    console.log(`📁 Monitoring log file: ${currentLogFile}`);
});

// Error handling
server.on('error', (error) => {
    console.error('❌ Server error:', error);
});

// Graceful shutdown handling
const gracefulShutdown = (signal) => {
    console.log(`\n🛑 Received ${signal}. Shutting down gracefully...`);
    
    // Close WebSocket server
    wss.close(() => {
        console.log('🔌 WebSocket server closed');
    });
    
    // Close HTTP server
    server.close(() => {
        console.log('✅ HTTP server stopped');
        process.exit(0);
    });
    
    // Force exit after 5 seconds if graceful shutdown fails
    setTimeout(() => {
        console.log('⚠️ Force shutting down...');
        process.exit(1);
    }, 5000);
};

// Handle different shutdown signals
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Windows-specific signal handling
if (process.platform === 'win32') {
    process.on('SIGBREAK', () => gracefulShutdown('SIGBREAK'));
}
