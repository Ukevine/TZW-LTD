const express = require('express');
const cors = require('cors');
const proxy = require('express-http-proxy');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS for frontend client
app.use(cors({
  origin: '*', // For development flexibility
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

// Log incoming requests to the gateway
app.use((req, res, next) => {
  console.log(`[GATEWAY] Routing request: ${req.method} ${req.url}`);
  next();
});

// Serve Swagger specification
app.get('/swagger.json', (req, res) => {
  res.sendFile(path.join(__dirname, 'swagger.json'));
});

// Serve interactive Swagger UI documentation page
app.get('/api-docs', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8" />
      <title>TZW LTD Fire Safety API Documentation</title>
      <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui.css" />
      <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,&lt;svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22&gt;&lt;text y=%22.9em%22 font-size=%2290%22&gt;🔥&lt;/text&gt;&lt;/svg&gt;" />
    </head>
    <body>
      <div id="swagger-ui"></div>
      <script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-bundle.js"></script>
      <script>
        window.onload = () => {
          window.ui = SwaggerUIBundle({
            url: '/swagger.json',
            dom_id: '#swagger-ui',
            deepLinking: true,
            presets: [
              SwaggerUIBundle.presets.apis
            ]
          });
        };
      </script>
    </body>
    </html>
  `);
});

// Routing Table mapping URLs to individual Microservices
const USER_SERVICE_URL = 'http://localhost:5001';
const EXTINGUISHER_SERVICE_URL = 'http://localhost:5002';
const REPORT_SERVICE_URL = 'http://localhost:5003';
const NOTIFICATION_SERVICE_URL = 'http://localhost:5004';

// 1. Route User and Auth requests
app.use('/api/auth', proxy(USER_SERVICE_URL, {
  proxyReqPathResolver: (req) => '/api/auth' + req.url
}));

// Route User management requests (Admin)
app.use('/api/users', proxy(USER_SERVICE_URL, {
  proxyReqPathResolver: (req) => '/api/users' + req.url
}));

// Route Admin User creation
app.use('/admin/users', proxy(USER_SERVICE_URL, {
  proxyReqPathResolver: (req) => '/api/admin/users' + req.url
}));

app.use('/api/admin/users', proxy(USER_SERVICE_URL, {
  proxyReqPathResolver: (req) => '/api/admin/users' + req.url
}));

// 2. Route Fire Extinguisher & Maintenance requests
app.use('/api/extinguishers', proxy(EXTINGUISHER_SERVICE_URL, {
  proxyReqPathResolver: (req) => '/api/extinguishers' + req.url
}));

// 3. Route Reporting requests
app.use('/api/reports', proxy(REPORT_SERVICE_URL, {
  proxyReqPathResolver: (req) => '/api/reports' + req.url
}));

// 4. Route Notification requests
app.use('/api/notifications', proxy(NOTIFICATION_SERVICE_URL, {
  proxyReqPathResolver: (req) => '/api/notifications' + req.url
}));

// Fallback error route
app.use((req, res) => {
  res.status(404).json({ error: 'Gateway Route Not Found' });
});

app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`API Gateway is active on http://localhost:${PORT}`);
  console.log(`Routing mappings:`);
  console.log(`  - /api/auth          => User Service (:5001)`);
  console.log(`  - /api/users         => User Service (:5001)`);
  console.log(`  - /api/extinguishers => Extinguisher Service (:5002)`);
  console.log(`  - /api/reports       => Report Service (:5003)`);
  console.log(`  - /api/notifications => Notification Service (:5004)`);
  console.log(`=======================================================`);
});
