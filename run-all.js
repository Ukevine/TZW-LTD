const { spawn } = require('child_process');
const path = require('path');

const services = [
  { name: 'Gateway', dir: 'backend/gateway', cmd: 'node', args: ['index.js'], color: '\x1b[36m' }, // Cyan
  { name: 'Auth Service', dir: 'backend/auth-service', cmd: 'node', args: ['index.js'], color: '\x1b[32m' }, // Green
  { name: 'Extinguisher Service', dir: 'backend/extinguisher-service', cmd: 'node', args: ['index.js'], color: '\x1b[33m' }, // Yellow
  { name: 'Report Service', dir: 'backend/report-service', cmd: 'node', args: ['index.js'], color: '\x1b[34m' }, // Blue
  { name: 'Notification Service', dir: 'backend/notification-service', cmd: 'node', args: ['index.js'], color: '\x1b[35m' }, // Magenta
  { name: 'Frontend', dir: 'frontend', cmd: 'npm', args: ['run', 'dev'], color: '\x1b[31m' } // Red
];

const children = [];

function log(service, text) {
  const lines = text.toString().split('\n');
  lines.forEach(line => {
    if (line.trim()) {
      console.log(`${service.color}[${service.name}] ${line}\x1b[0m`);
    }
  });
}

console.log('\x1b[1m\x1b[34m=== Starting Fire Extinguisher Management Microservices ===\x1b[0m\n');

services.forEach(service => {
  const cwd = path.join(__dirname, service.dir);
  
  // Use shell: true for npm cmd on Windows
  const isNpm = service.cmd === 'npm';
  const cmd = isNpm && process.platform === 'win32' ? 'npm.cmd' : service.cmd;
  
  const child = spawn(cmd, service.args, {
    cwd,
    shell: true
  });
  
  child.stdout.on('data', data => log(service, data));
  child.stderr.on('data', data => log(service, data));
  
  child.on('close', code => {
    console.log(`\x1b[31m[${service.name}] Process exited with code ${code}\x1b[0m`);
  });
  
  children.push(child);
});

// Handle termination signals
process.on('SIGINT', () => {
  console.log('\n\x1b[33mStopping all services...\x1b[0m');
  children.forEach(child => {
    child.kill();
  });
  process.exit();
});

process.on('exit', () => {
  children.forEach(child => {
    child.kill();
  });
});
