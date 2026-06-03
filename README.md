# Fire Extinguisher Management System (TZW LTD)

This repository contains the **Fire Extinguisher Management System** built using a RESTful Microservices Architecture.

## 📂 Project Structure

```text
/
├── backend/
│   ├── gateway/                  # API Gateway (Port 5000) & Swagger Docs (/api-docs)
│   ├── auth-service/             # User Management & Auth Service (Port 5001)
│   ├── extinguisher-service/     # Extinguisher, Inspections & Maintenance (Port 5002)
│   ├── report-service/           # Statistics and CSV/PDF Exporters (Port 5003)
│   └── notification-service/     # OTP & Alert Mailer Service (Port 5004)
├── frontend/                     # React Frontend SPA (Vite, Port 3000)
├── database.sql                  # Database Schema and mock seed records
├── init-db.js                    # PostgreSQL initialization script
├── test-apis.js                  # Integration test runner
├── run-all.js                    # Concurrently launch script
└── package.json                  # Root orchestrator package.json
```

---

## 🛠️ Step 1: Installation & Configuration

1. **Install all dependencies:**
   From the root directory, run the installer to automatically install dependencies for the root, all backend microservices, and the frontend:
   ```bash
   npm run install:all
   ```

2. **Configure environment variables:**
   A local [.env](file:///c:/JACKET/RESTFUL/TZW%20LTD/.env) file is pre-created at the root of the workspace. Open and verify your PostgreSQL parameters:
   ```env
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=your_postgres_password
   DB_NAME=postgres
   ```

3. **Initialize and Seed Database:**
   Ensure PostgreSQL is running locally, then initialize the database tables and seed mock data:
   ```bash
   node init-db.js
   ```

---

## 🚀 Step 2: Running the System

### Option A: Run everything concurrently (Recommended)
To start all 5 backend services and the frontend client simultaneously with color-coded console logs:
```bash
npm start
```
- Open `http://localhost:3000` to access the Frontend.
- Open `http://localhost:5000/api-docs` to access the Interactive API Docs.

---

### Option B: Run each service individually
If you want to run specific microservices or the frontend one by one, open a separate terminal window for each service and run the corresponding commands:

#### 1. API Gateway (Port `5000`)
```bash
cd backend/gateway
npm start
```

#### 2. Authentication Service (Port `5001`)
```bash
cd backend/auth-service
npm start
```

#### 3. Fire Extinguisher Service (Port `5002`)
```bash
cd backend/extinguisher-service
npm start
```

#### 4. Reporting Service (Port `5003`)
```bash
cd backend/report-service
npm start
```

#### 5. Notification Service (Port `5004`)
```bash
cd backend/notification-service
npm start
```

#### 6. React Frontend Client (Port `3000`)
```bash
cd frontend
npm run dev
```

---

## 🧪 Step 3: Running Integration Tests

Once the backend services are running (either via Option A or Option B), run the test script in a separate terminal from the root folder:
```bash
node test-apis.js
```
This runs a diagnostic suite against your active API Gateway endpoints.
