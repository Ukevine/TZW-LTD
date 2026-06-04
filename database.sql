-- Database setup script for TZW LTD Fire Extinguisher Management System

-- Drop tables if they exist to start fresh
DROP TABLE IF EXISTS maintenance_logs CASCADE;
DROP TABLE IF EXISTS inspections CASCADE;
DROP TABLE IF EXISTS extinguisher_assignments CASCADE;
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
    role VARCHAR(50) NOT NULL CHECK (role IN ('ADMIN', 'INSPECTOR', 'USER')),
    status VARCHAR(50) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Active', 'Inactive')),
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
    used BOOLEAN DEFAULT FALSE,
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

-- 4. Extinguisher Assignments Table (Strict RBAC mapping)
CREATE TABLE extinguisher_assignments (
    id SERIAL PRIMARY KEY,
    extinguisher_id INT UNIQUE NOT NULL REFERENCES extinguishers(id) ON DELETE CASCADE,
    inspector_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_by INT NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Inspections Table
CREATE TABLE inspections (
    id SERIAL PRIMARY KEY,
    assignment_id INT NOT NULL REFERENCES extinguisher_assignments(id) ON DELETE CASCADE,
    scheduled_date DATE NOT NULL,
    scheduled_time TIME NOT NULL,
    status VARCHAR(50) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Completed', 'Overdue')),
    inspection_status VARCHAR(50) CHECK (inspection_status IN ('OK', 'NEEDS_MAINTENANCE', 'FAULTY')),
    issues_identified TEXT,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_inspections_status ON inspections(status);

-- 6. Maintenance Logs Table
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
-- password hash for 'kevine2026': $2a$10$GTWsvNp2nj6tomKTjFUsf.6WuwvOqTLlBBDBquOSSz6fpbMsZrFyS
-- password hash for 'password123': $2a$10$RFkD1YRSs4pHI1/aGw7khe/TMrJEy3ASg29ze6z6pckRC8LiENnnm
-- ==========================================

-- Seed Users
INSERT INTO users (first_name, last_name, email, password_hash, role, status) VALUES
('Uwase', 'Kevine', 'uwasek21@gmail.com', '$2a$10$GTWsvNp2nj6tomKTjFUsf.6WuwvOqTLlBBDBquOSSz6fpbMsZrFyS', 'ADMIN', 'Active'),
('System', 'Admin', 'admin@tzw.com', '$2a$10$RFkD1YRSs4pHI1/aGw7khe/TMrJEy3ASg29ze6z6pckRC8LiENnnm', 'ADMIN', 'Active'),
('John', 'Inspector', 'inspector@tzw.com', '$2a$10$RFkD1YRSs4pHI1/aGw7khe/TMrJEy3ASg29ze6z6pckRC8LiENnnm', 'INSPECTOR', 'Active'),
('Jane', 'Client', 'user@tzw.com', '$2a$10$RFkD1YRSs4pHI1/aGw7khe/TMrJEy3ASg29ze6z6pckRC8LiENnnm', 'USER', 'Active');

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

-- Seed Assignments (All assigned to John Inspector, ID = 3, assigned by Uwase Kevine, ID = 1)
INSERT INTO extinguisher_assignments (extinguisher_id, inspector_id, assigned_by) VALUES
(1, 3, 1),
(2, 3, 1),
(3, 3, 1),
(4, 3, 1),
(5, 3, 1),
(6, 3, 1),
(7, 3, 1),
(8, 3, 1);

-- Seed Inspections
INSERT INTO inspections (assignment_id, scheduled_date, scheduled_time, status, inspection_status, issues_identified, notes) VALUES
(1, '2026-05-15', '10:00:00', 'Completed', 'NEEDS_MAINTENANCE', 'Minor pressure drop', 'Pressure test and safety pin replacement. Pressure restored to operational standards.'),
(2, '2026-05-18', '11:30:00', 'Completed', 'OK', NULL, 'Nozzle cleaning and indicator checks. Hose cleaned and nozzle cleared.'),
(3, '2026-06-10', '14:00:00', 'Pending', NULL, NULL, NULL),
(4, '2026-03-05', '09:00:00', 'Overdue', NULL, NULL, NULL),
(5, '2026-05-28', '15:30:00', 'Completed', 'NEEDS_MAINTENANCE', 'Discharged / Broken Seal', 'Recharged cylinder and replaced seal. Extinguisher sent for maintenance and is now active.'),
(7, '2026-06-12', '10:00:00', 'Pending', NULL, NULL, NULL);

-- Seed Maintenance Logs
INSERT INTO maintenance_logs (extinguisher_id, inspector_id, action_taken, maintenance_date, issues_identified, notes) VALUES
(1, 3, 'Pressure test and safety pin replacement', '2026-05-15', 'Minor pressure drop', 'Pressure restored to operational standards.'),
(2, 3, 'Nozzle cleaning and indicator checks', '2026-05-18', 'Dust accumulation on hose', 'Hose cleaned and nozzle cleared.'),
(5, 3, 'Recharged cylinder and replaced seal', '2026-05-28', 'Discharged / Broken Seal', 'Extinguisher sent for maintenance and is now active but marked for return observation.');
