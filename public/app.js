class LogViewer {
    constructor() {
        this.ws = null;
        this.isConnected = false;
        this.isPaused = false;
        this.autoScroll = true;
        this.maxLines = 10;
        this.logs = [];
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 2000;
        
        this.initializeElements();
        this.bindEvents();
        this.connectWebSocket();
    }

    initializeElements() {
        // Connection status
        this.connectionStatus = document.getElementById('connectionStatus');
        
        // File input
        this.logFilePathInput = document.getElementById('logFilePath');
        this.setLogFileBtn = document.getElementById('setLogFile');
        this.currentFileSpan = document.getElementById('currentFile');
        
        // Statistics
        this.totalLinesSpan = document.getElementById('totalLines');
        this.connectedClientsSpan = document.getElementById('connectedClients');
        this.lastUpdateSpan = document.getElementById('lastUpdate');
        
        // Controls
        this.clearLogsBtn = document.getElementById('clearLogs');
        this.autoScrollBtn = document.getElementById('autoScroll');
        this.maxLinesSelect = document.getElementById('maxLines');
        this.pauseResumeBtn = document.getElementById('pauseResume');
        this.exportLogsBtn = document.getElementById('exportLogs');
        
        // Log content
        this.logContent = document.getElementById('logContent');
    }

    bindEvents() {
        // File operations
        this.setLogFileBtn.addEventListener('click', () => this.setLogFile());
        this.logFilePathInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.setLogFile();
        });

        // Controls
        this.clearLogsBtn.addEventListener('click', () => this.clearLogs());
        this.autoScrollBtn.addEventListener('click', () => this.toggleAutoScroll());
        this.maxLinesSelect.addEventListener('change', () => this.updateMaxLines());
        this.pauseResumeBtn.addEventListener('click', () => this.togglePause());
        this.exportLogsBtn.addEventListener('click', () => this.exportLogs());

        // Window events
        window.addEventListener('beforeunload', () => this.disconnect());
    }

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        try {
            this.ws = new WebSocket(wsUrl);
            
            this.ws.onopen = () => {
                console.log('WebSocket connected');
                this.isConnected = true;
                this.reconnectAttempts = 0;
                this.updateConnectionStatus(true);
                
                // Start heartbeat to keep connection alive
                this.startHeartbeat();
            };

            this.ws.onmessage = (event) => {
                this.handleWebSocketMessage(event.data);
            };

            this.ws.onclose = () => {
                console.log('WebSocket disconnected');
                this.isConnected = false;
                this.updateConnectionStatus(false);
                this.scheduleReconnect();
            };

            this.ws.onerror = (error) => {
                console.error('WebSocket error:', error);
                this.updateConnectionStatus(false);
            };

        } catch (error) {
            console.error('Failed to connect WebSocket:', error);
            this.scheduleReconnect();
        }
    }

    scheduleReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            console.log(`Scheduling reconnect attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${this.reconnectDelay}ms`);
            
            setTimeout(() => {
                if (!this.isConnected) {
                    this.connectWebSocket();
                }
            }, this.reconnectDelay);
        } else {
            console.error('Max reconnect attempts reached');
            this.showError('Failed to connect to server after multiple attempts');
        }
    }

    handleWebSocketMessage(data) {
        try {
            const message = JSON.parse(data);
            
            switch (message.type) {
                case 'initial':
                    this.handleInitialLogs(message);
                    break;
                case 'update':
                    this.handleLogUpdate(message);
                    break;
                case 'fileChangeResponse':
                    this.handleFileChangeResponse(message);
                    break;
                case 'fileChanged':
                    this.handleFileChanged(message);
                    break;
                case 'pong':
                    console.log('💓 Received pong from server');
                    break;
                default:
                    console.warn('Unknown message type:', message.type);
            }
        } catch (error) {
            console.error('Error parsing WebSocket message:', error);
        }
    }

    handleInitialLogs(message) {
        this.logs = message.logs || [];
        this.totalLinesSpan.textContent = message.totalLines || 0;
        this.renderLogs();
        this.updateLastUpdate();
    }

    handleLogUpdate(message) {
        if (this.isPaused) return;

        const newLogs = message.logs || [];
        this.logs.push(...newLogs);
        
        // Keep only the last maxLines
        if (this.logs.length > this.maxLines) {
            this.logs = this.logs.slice(-this.maxLines);
        }

        this.renderNewLogs(newLogs);
        this.updateLastUpdate();
    }

    handleFileChangeResponse(message) {
        console.log('File change response:', message);
        if (message.success) {
            this.showSuccess(`Log file changed to: ${message.filePath}`);
        } else {
            this.showError(`Failed to change log file: ${message.message}`);
        }
    }

    handleFileChanged(message) {
        console.log('File changed notification:', message);
        this.showInfo(`Now monitoring: ${message.filePath}`);
    }

    renderLogs() {
        this.logContent.innerHTML = '';
        
        if (this.logs.length === 0) {
            this.showWelcomeMessage();
            return;
        }

        this.logs.forEach((log, index) => {
            this.addLogLine(log, false);
        });

        if (this.autoScroll) {
            this.scrollToBottom();
        }
    }

    renderNewLogs(newLogs) {
        newLogs.forEach(log => {
            this.addLogLine(log, true);
        });

        if (this.autoScroll) {
            this.scrollToBottom();
        }
    }

    addLogLine(log, isNew = false) {
        const logLine = document.createElement('div');
        logLine.className = `log-line ${isNew ? 'new' : ''}`;
        logLine.textContent = log;
        
        this.logContent.appendChild(logLine);

        // Remove old lines if we exceed maxLines
        const logLines = this.logContent.querySelectorAll('.log-line');
        if (logLines.length > this.maxLines) {
            const linesToRemove = logLines.length - this.maxLines;
            for (let i = 0; i < linesToRemove; i++) {
                this.logContent.removeChild(logLines[i]);
            }
        }
    }

    showWelcomeMessage() {
        this.logContent.innerHTML = `
            <div class="welcome-message">
                <i class="fas fa-info-circle"></i>
                <p>Select a log file to start monitoring in real-time</p>
            </div>
        `;
    }

    scrollToBottom() {
        this.logContent.scrollTop = this.logContent.scrollHeight;
    }

    async setLogFile() {
        const filePath = this.logFilePathInput.value.trim();
        
        if (!filePath) {
            this.showError('Please enter a log file path');
            return;
        }

        this.setLogFileBtn.disabled = true;
        this.setLogFileBtn.innerHTML = '<span class="loading"></span> Setting...';

        try {
            const response = await fetch('/api/upload', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ filePath })
            });

            const result = await response.json();

            if (response.ok) {
                this.currentFileSpan.innerHTML = `<span>${filePath}</span>`;
                this.showSuccess('Log file set successfully');
                this.clearLogs();
            } else {
                this.showError(result.error || 'Failed to set log file');
            }
        } catch (error) {
            console.error('Error setting log file:', error);
            this.showError('Failed to connect to server');
        } finally {
            this.setLogFileBtn.disabled = false;
            this.setLogFileBtn.innerHTML = '<i class="fas fa-play"></i> Start Watching';
        }
    }

    clearLogs() {
        this.logs = [];
        this.renderLogs();
        this.totalLinesSpan.textContent = '0';
        this.lastUpdateSpan.textContent = 'Never';
    }

    toggleAutoScroll() {
        this.autoScroll = !this.autoScroll;
        this.autoScrollBtn.classList.toggle('active', this.autoScroll);
        
        if (this.autoScroll) {
            this.scrollToBottom();
        }
    }

    updateMaxLines() {
        this.maxLines = parseInt(this.maxLinesSelect.value);
        
        // Trim logs if necessary
        if (this.logs.length > this.maxLines) {
            this.logs = this.logs.slice(-this.maxLines);
            this.renderLogs();
        }
    }

    togglePause() {
        this.isPaused = !this.isPaused;
        
        if (this.isPaused) {
            this.pauseResumeBtn.innerHTML = '<i class="fas fa-play"></i> Resume';
            this.pauseResumeBtn.classList.add('btn-secondary');
            this.pauseResumeBtn.classList.remove('btn-primary');
        } else {
            this.pauseResumeBtn.innerHTML = '<i class="fas fa-pause"></i> Pause';
            this.pauseResumeBtn.classList.remove('btn-secondary');
            this.pauseResumeBtn.classList.add('btn-primary');
        }
    }

    exportLogs() {
        if (this.logs.length === 0) {
            this.showError('No logs to export');
            return;
        }

        const content = this.logs.join('\n');
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `logs_${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        this.showSuccess('Logs exported successfully');
    }

    updateConnectionStatus(connected) {
        if (connected) {
            this.connectionStatus.className = 'status online';
            this.connectionStatus.innerHTML = '<i class="fas fa-circle"></i> Connected';
        } else {
            this.connectionStatus.className = 'status offline';
            this.connectionStatus.innerHTML = '<i class="fas fa-circle"></i> Disconnected';
        }
    }

    updateLastUpdate() {
        this.lastUpdateSpan.textContent = new Date().toLocaleTimeString();
    }

    showError(message) {
        this.showNotification(message, 'error');
    }

    showSuccess(message) {
        this.showNotification(message, 'success');
    }

    showInfo(message) {
        this.showNotification(message, 'info');
    }

    showNotification(message, type) {
        // Remove existing notifications
        const existingNotifications = document.querySelectorAll('.notification');
        existingNotifications.forEach(notification => notification.remove());

        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;
        
        // Add to page
        document.body.appendChild(notification);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 5000);
    }

    disconnect() {
        this.stopHeartbeat();
        if (this.ws) {
            this.ws.close();
        }
    }

    startHeartbeat() {
        // Send ping every 30 seconds to keep connection alive
        this.heartbeatInterval = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                try {
                    this.ws.send(JSON.stringify({ type: 'ping' }));
                    console.log('💓 Sent ping to server');
                } catch (error) {
                    console.error('Failed to send ping:', error);
                }
            }
        }, 30000);
    }

    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new LogViewer();
});

// Add notification styles
const style = document.createElement('style');
style.textContent = `
    .notification {
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 16px 20px;
        border-radius: 8px;
        color: white;
        font-weight: 500;
        z-index: 1000;
        animation: slideIn 0.3s ease-out;
        max-width: 300px;
    }
    
    .notification.error {
        background: #f56565;
    }
    
    .notification.success {
        background: #48bb78;
    }
    
    .notification.info {
        background: #4299e1;
    }
    
    @keyframes slideIn {
        from {
            transform: translateX(100%);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
`;
document.head.appendChild(style);
