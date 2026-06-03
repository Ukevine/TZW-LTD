-- Database setup script for TZW LTD Fire Extinguisher Management System

-- Drop tables if they exist to start fresh
DROP TABLE IF EXISTS maintenance_logs CASCADE;
DROP TABLE IF EXISTS inspections CASCADE;
DROP TABLE IF EXISTS extinguishers CASCADE;
DROP TABLE IF EXISTS otp_codes CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- 1. Users Table
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('Admin', 'Inspector', 'User')),
    status VARCHAR(50) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Active')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);

-- 2. OTP Codes Table (for email verification & MFA/login/recovery)
CREATE TABLE otp_codes (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    code VARCHAR(6) NOT NULL,
    purpose VARCHAR(50) NOT NULL CHECK (purpose IN ('register', 'login', 'reset')),
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_otp_codes_email ON otp_codes(email);

-- 3. Extinguishers Table
CREATE TABLE extinguishers (
    id SERIAL PRIMARY KEY,
    serial_number VARCHAR(100) UNIQUE NOT NULL,
    location VARCHAR(255) NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('Water', 'CO2', 'Foam', 'Dry Chemical')),
    size VARCHAR(50) NOT NULL CHECK (size IN ('2.5 lb', '5 lb', '9 lb', '12 lb')),
    installation_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    status VARCHAR(50) NOT NULL CHECK (status IN ('Active', 'Maintenance', 'Expired', 'Inactive')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_extinguishers_serial ON extinguishers(serial_number);
CREATE INDEX idx_extinguishers_status ON extinguishers(status);

-- 4. Inspections Table
CREATE TABLE inspections (
    id SERIAL PRIMARY KEY,
    extinguisher_id INT REFERENCES extinguishers(id) ON DELETE CASCADE,
    scheduled_date DATE NOT NULL,
    scheduled_time TIME NOT NULL,
    status VARCHAR(50) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Completed', 'Overdue')),
    inspector_id INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_inspections_extinguisher ON inspections(extinguisher_id);
CREATE INDEX idx_inspections_status ON inspections(status);

-- 5. Maintenance Logs Table
CREATE TABLE maintenance_logs (
    id SERIAL PRIMARY KEY,
    extinguisher_id INT REFERENCES extinguishers(id) ON DELETE CASCADE,
    inspector_id INT REFERENCES users(id) ON DELETE SET NULL,
    action_taken VARCHAR(255) NOT NULL,
    maintenance_date DATE NOT NULL,
    issues_identified VARCHAR(255),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_maintenance_extinguisher ON maintenance_logs(extinguisher_id);

-- ==========================================
-- SEED DATA
-- Default password for all seeded users is 'password123'
-- Bcrypt hash for 'password123': $2a$10$r9GgX1f6v4l5a8k0e0M1de2zOUpW3uB7G/XQ7B3Y9c9.vVl2uWdG.
-- ==========================================

-- Seed Users
INSERT INTO users (first_name, last_name, email, password_hash, role, status) VALUES
('System', 'Admin', 'admin@tzw.com', '$2a$10$r9GgX1f6v4l5a8k0e0M1de2zOUpW3uB7G/XQ7B3Y9c9.vVl2uWdG.', 'Admin', 'Active'),
('John', 'Inspector', 'inspector@tzw.com', '$2a$10$r9GgX1f6v4l5a8k0e0M1de2zOUpW3uB7G/XQ7B3Y9c9.vVl2uWdG.', 'Inspector', 'Active'),
('Jane', 'Client', 'user@tzw.com', '$2a$10$r9GgX1f6v4l5a8k0e0M1de2zOUpW3uB7G/XQ7B3Y9c9.vVl2uWdG.', 'User', 'Active');

-- Seed Extinguishers
INSERT INTO extinguishers (serial_number, location, type, size, installation_date, expiry_date, status) VALUES
('EXT-2026-001', 'Ground Floor Main Lobby', 'CO2', '9 lb', '2024-01-15', '2029-01-15', 'Active'),
('EXT-2026-002', 'Server Room A', 'Dry Chemical', '12 lb', '2024-02-10', '2029-02-10', 'Active'),
('EXT-2026-003', 'Second Floor Kitchenette', 'Foam', '5 lb', '2023-06-20', '2028-06-20', 'Active'),
('EXT-2026-004', 'Warehouse Loading Dock B', 'Dry Chemical', '12 lb', '2020-03-01', '2025-03-01', 'Expired'),
('EXT-2026-005', 'Third Floor Office Corridors', 'Water', '2.5 lb', '2024-05-01', '2029-05-01', 'Maintenance'),
('EXT-2026-006', 'Main Electrical Switchboard Room', 'CO2', '9 lb', '2024-05-10', '2029-05-10', 'Active'),
('EXT-2026-007', 'Basement Parking Row G', 'Dry Chemical', '12 lb', '2022-11-12', '2027-11-12', 'Active'),
('EXT-2026-008', 'Cafeteria Kitchen Area', 'Foam', '9 lb', '2024-04-18', '2029-04-18', 'Active');

-- Seed Inspections
INSERT INTO inspections (extinguisher_id, scheduled_date, scheduled_time, status, inspector_id) VALUES
(1, '2026-05-15', '10:00:00', 'Completed', 2),
(2, '2026-05-18', '11:30:00', 'Completed', 2),
(3, '2026-06-10', '14:00:00', 'Pending', NULL),
(4, '2026-03-05', '09:00:00', 'Overdue', NULL),
(5, '2026-05-28', '15:30:00', 'Completed', 2),
(7, '2026-06-12', '10:00:00', 'Pending', NULL);

-- Seed Maintenance Logs
INSERT INTO maintenance_logs (extinguisher_id, inspector_id, action_taken, maintenance_date, issues_identified, notes) VALUES
(1, 2, 'Pressure test and safety pin replacement', '2026-05-15', 'Minor pressure drop', 'Pressure restored to operational standards.'),
(2, 2, 'Nozzle cleaning and indicator checks', '2026-05-18', 'Dust accumulation on hose', 'Hose cleaned and nozzle cleared.'),
(5, 2, 'Recharged cylinder and replaced seal', '2026-05-28', 'Discharged / Broken Seal', 'Extinguisher sent for maintenance and is now active but marked for return observation.');
