const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const db = require('./db');

require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const app = express();
const PORT = process.env.PORT || 5001;
const JWT_SECRET = process.env.JWT_SECRET || 'tzw_secret_jwt_key_2026_safe';

app.use(cors());
app.use(express.json());

// Log middleware
app.use((req, res, next) => {
  console.log(`[USER-SERVICE] ${req.method} ${req.url}`);
  next();
});

// Helper to notify Notification Service
async function sendEmailNotification(email, subject, text, html) {
  try {
    const notifyUrl = 'http://localhost:5004/api/notifications/send-email';
    const res = await fetch(notifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, subject, text, html })
    });
    if (!res.ok) {
      console.warn(`[USER-SERVICE] Notification service returned code ${res.status}`);
    }
  } catch (error) {
    console.error(`[USER-SERVICE] Failed to send email to ${email}: ${error.message}`);
  }
}

// Generate a random 6-digit OTP
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// JWT Authentication Middleware
const authenticateJWT = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    jwt.verify(token, JWT_SECRET, (err, decoded) => {
      if (err) {
        return res.status(403).json({ error: 'Invalid or expired token' });
      }
      req.user = decoded;
      next();
    });
  } else {
    res.status(401).json({ error: 'Authorization token is required' });
  }
};

// --- AUTHENTICATION ENDPOINTS ---

// 1. User Registration
app.post('/api/auth/register', async (req, res) => {
  const { first_name, last_name, email, password, role } = req.body;

  if (!first_name || !last_name || !email || !password) {
    return res.status(400).json({ error: 'First Name, Last Name, Email, and Password are required' });
  }

  // Basic email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: 'Invalid email address format' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long' });
  }

  const assignedRole = role && ['Admin', 'Inspector', 'User'].includes(role) ? role : 'User';

  try {
    // Check if user already exists
    const userCheck = await db.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase().trim()]);
    if (userCheck.rows.length > 0) {
      return res.status(409).json({ error: 'A user with this email address already exists' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    
    // Insert user as Pending verification
    const newUser = await db.query(
      `INSERT INTO users (first_name, last_name, email, password_hash, role, status)
       VALUES ($1, $2, $3, $4, $5, 'Pending') RETURNING id, first_name, last_name, email, role, status`,
      [first_name, last_name, email.toLowerCase().trim(), passwordHash, assignedRole]
    );

    // Generate verification OTP
    const otp = generateOTP();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry

    await db.query(
      'INSERT INTO otp_codes (email, code, purpose, expires_at) VALUES ($1, $2, $3, $4)',
      [email.toLowerCase().trim(), otp, 'register', expiresAt]
    );

    // Send email via Notification Service
    const textContent = `Welcome to TZW LTD Fire Safety! Your verification OTP code is ${otp}. It will expire in 10 minutes.`;
    const htmlContent = `
      <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 8px; max-width: 500px;">
        <h2 style="color: #d32f2f;">Verify Your Email Address</h2>
        <p>Thank you for registering with TZW LTD Fire Safety Management. Use the OTP code below to verify your email:</p>
        <div style="font-size: 24px; font-weight: bold; background: #f5f5f5; padding: 10px; text-align: center; letter-spacing: 5px; color: #333; margin: 20px 0; border-radius: 4px;">
          ${otp}
        </div>
        <p style="color: #666; font-size: 12px;">This code is valid for 10 minutes. If you did not request this, please ignore this email.</p>
      </div>
    `;

    // Fire-and-forget or await, let's fire-and-forget to keep registration response fast
    sendEmailNotification(email.toLowerCase().trim(), 'Verify Your TZW LTD Account', textContent, htmlContent);

    res.status(201).json({
      message: 'Registration successful. A verification OTP has been sent to your email.',
      user: newUser.rows[0],
      otp_required: true
    });
  } catch (error) {
    console.error('[USER-SERVICE] Registration error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. OTP Verification
app.post('/api/auth/verify-otp', async (req, res) => {
  const { email, code, purpose } = req.body;

  if (!email || !code || !purpose) {
    return res.status(400).json({ error: 'Email, OTP code, and purpose are required' });
  }

  try {
    const cleanEmail = email.toLowerCase().trim();
    
    // Find the latest valid OTP code for this email and purpose
    const otpRes = await db.query(
      `SELECT * FROM otp_codes 
       WHERE email = $1 AND code = $2 AND purpose = $3 AND expires_at > NOW() 
       ORDER BY created_at DESC LIMIT 1`,
      [cleanEmail, code, purpose]
    );

    if (otpRes.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired OTP code' });
    }

    // Delete used OTP
    await db.query('DELETE FROM otp_codes WHERE id = $1', [otpRes.rows[0].id]);

    if (purpose === 'register') {
      // Activate user account
      const updateRes = await db.query(
        `UPDATE users SET status = 'Active', updated_at = CURRENT_TIMESTAMP 
         WHERE email = $1 RETURNING id, first_name, last_name, email, role, status`,
        [cleanEmail]
      );
      
      if (updateRes.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Generate JWT directly upon successful verification
      const user = updateRes.rows[0];
      const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '24h' });

      return res.status(200).json({
        message: 'Account successfully verified and activated.',
        token,
        user
      });
    }

    if (purpose === 'reset') {
      // Return a temporary token or just confirm validation
      return res.status(200).json({
        message: 'OTP verified successfully. You can now reset your password.',
        verified: true
      });
    }

    res.status(400).json({ error: 'Invalid purpose specified' });
  } catch (error) {
    console.error('[USER-SERVICE] OTP verification error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 3. User Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const cleanEmail = email.toLowerCase().trim();
    const userRes = await db.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);

    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = userRes.rows[0];

    // Check if account is active
    if (user.status === 'Pending') {
      // Re-generate OTP code to allow user to verify
      const otp = generateOTP();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await db.query('INSERT INTO otp_codes (email, code, purpose, expires_at) VALUES ($1, $2, $3, $4)', [cleanEmail, otp, 'register', expiresAt]);
      
      sendEmailNotification(cleanEmail, 'Verify Your TZW LTD Account', `Your verification OTP is ${otp}.`, `<h2>Verify Email</h2><p>OTP: <strong>${otp}</strong></p>`);

      return res.status(403).json({
        error: 'Your account is pending verification. A new OTP has been sent to your email.',
        otp_required: true,
        email: cleanEmail
      });
    }

    const isMatch = bcrypt.compareSync(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Success: Generate JWT Token
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '24h' });

    res.status(200).json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        role: user.role,
        status: user.status
      }
    });
  } catch (error) {
    console.error('[USER-SERVICE] Login error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 4. Password Recovery - Forgot Password (Generate OTP)
app.post('/api/auth/forgot-password', async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email address is required' });
  }

  try {
    const cleanEmail = email.toLowerCase().trim();
    const userRes = await db.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);

    if (userRes.rows.length === 0) {
      // Avoid revealing that user doesn't exist for security reasons, but we can return success
      return res.status(200).json({ message: 'If the email exists in our system, a password recovery code has been sent.' });
    }

    // Generate recovery OTP
    const otp = generateOTP();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 mins

    await db.query('INSERT INTO otp_codes (email, code, purpose, expires_at) VALUES ($1, $2, $3, $4)', [cleanEmail, otp, 'reset', expiresAt]);

    const textContent = `Reset your TZW LTD password using recovery code ${otp}. It will expire in 10 minutes.`;
    const htmlContent = `
      <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 8px; max-width: 500px;">
        <h2 style="color: #d32f2f;">Password Recovery</h2>
        <p>You requested a password reset. Use the recovery code below to update your password:</p>
        <div style="font-size: 24px; font-weight: bold; background: #f5f5f5; padding: 10px; text-align: center; letter-spacing: 5px; color: #333; margin: 20px 0; border-radius: 4px;">
          ${otp}
        </div>
        <p style="color: #666; font-size: 12px;">This code is valid for 10 minutes. If you did not request this, please ignore this email.</p>
      </div>
    `;

    sendEmailNotification(cleanEmail, 'Password Recovery - TZW LTD', textContent, htmlContent);

    res.status(200).json({
      message: 'Password recovery code has been sent to your email.',
      email: cleanEmail
    });
  } catch (error) {
    console.error('[USER-SERVICE] Forgot password error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 5. Password Recovery - Reset Password (with OTP)
app.post('/api/auth/reset-password', async (req, res) => {
  const { email, code, new_password } = req.body;

  if (!email || !code || !new_password) {
    return res.status(400).json({ error: 'Email, recovery OTP, and new password are required' });
  }

  if (new_password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long' });
  }

  try {
    const cleanEmail = email.toLowerCase().trim();

    // Verify OTP
    const otpRes = await db.query(
      `SELECT * FROM otp_codes 
       WHERE email = $1 AND code = $2 AND purpose = 'reset' AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [cleanEmail, code]
    );

    if (otpRes.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired recovery code' });
    }

    // Delete code
    await db.query('DELETE FROM otp_codes WHERE id = $1', [otpRes.rows[0].id]);

    // Update password
    const hashed = bcrypt.hashSync(new_password, 10);
    const updateRes = await db.query(
      'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE email = $2 RETURNING id',
      [hashed, cleanEmail]
    );

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.status(200).json({ message: 'Password has been reset successfully. You can now login.' });
  } catch (error) {
    console.error('[USER-SERVICE] Reset password error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// --- PROFILE MANAGEMENT ENDPOINTS (JWT SECURED) ---

// 1. View Profile
app.get('/api/auth/profile', authenticateJWT, async (req, res) => {
  try {
    const userRes = await db.query(
      'SELECT id, first_name, last_name, email, role, status, created_at FROM users WHERE id = $1',
      [req.user.id]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User profile not found' });
    }

    res.status(200).json(userRes.rows[0]);
  } catch (error) {
    console.error('[USER-SERVICE] Get profile error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. Update Profile Information
app.put('/api/auth/profile', authenticateJWT, async (req, res) => {
  const { first_name, last_name } = req.body;

  if (!first_name || !last_name) {
    return res.status(400).json({ error: 'First Name and Last Name are required' });
  }

  try {
    const updateRes = await db.query(
      `UPDATE users 
       SET first_name = $1, last_name = $2, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $3 RETURNING id, first_name, last_name, email, role, status`,
      [first_name, last_name, req.user.id]
    );

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.status(200).json({
      message: 'Profile updated successfully',
      user: updateRes.rows[0]
    });
  } catch (error) {
    console.error('[USER-SERVICE] Update profile error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 3. Change Password
app.put('/api/auth/change-password', authenticateJWT, async (req, res) => {
  const { old_password, new_password } = req.body;

  if (!old_password || !new_password) {
    return res.status(400).json({ error: 'Old password and new password are required' });
  }

  if (new_password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long' });
  }

  try {
    // Get current password hash
    const userRes = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { password_hash } = userRes.rows[0];

    // Verify old password
    const isMatch = bcrypt.compareSync(old_password, password_hash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Incorrect current password' });
    }

    // Set new password
    const hashed = bcrypt.hashSync(new_password, 10);
    await db.query(
      'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [hashed, req.user.id]
    );

    res.status(200).json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('[USER-SERVICE] Change password error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 4. Admin Endpoint - List and Manage Users
app.get('/api/users', authenticateJWT, async (req, res) => {
  if (req.user.role !== 'Admin') {
    return res.status(430).json({ error: 'Forbidden: Admin access only' });
  }

  try {
    const usersRes = await db.query(
      'SELECT id, first_name, last_name, email, role, status, created_at FROM users ORDER BY created_at DESC'
    );
    res.status(200).json(usersRes.rows);
  } catch (error) {
    console.error('[USER-SERVICE] Get all users error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 5. Admin Endpoint - Update User Role / Status
app.put('/api/users/:id', authenticateJWT, async (req, res) => {
  if (req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Forbidden: Admin access only' });
  }

  const { id } = req.params;
  const { role, status } = req.body;

  try {
    const fieldsToUpdate = [];
    const params = [];
    let paramIndex = 1;

    if (role && ['Admin', 'Inspector', 'User'].includes(role)) {
      fieldsToUpdate.push(`role = $${paramIndex++}`);
      params.push(role);
    }

    if (status && ['Pending', 'Active'].includes(status)) {
      fieldsToUpdate.push(`status = $${paramIndex++}`);
      params.push(status);
    }

    if (fieldsToUpdate.length === 0) {
      return res.status(400).json({ error: 'No valid fields provided for update' });
    }

    params.push(id);
    const queryStr = `UPDATE users SET ${fieldsToUpdate.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = $${paramIndex} RETURNING id, first_name, last_name, email, role, status`;
    
    const updateRes = await db.query(queryStr, params);

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.status(200).json({
      message: 'User updated successfully',
      user: updateRes.rows[0]
    });
  } catch (error) {
    console.error('[USER-SERVICE] Update user by admin error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 6. Admin Endpoint - Delete User
app.delete('/api/users/:id', authenticateJWT, async (req, res) => {
  if (req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Forbidden: Admin access only' });
  }

  const { id } = req.params;

  // Prevent admin from deleting their own account
  if (req.user.id === parseInt(id)) {
    return res.status(400).json({ error: 'You cannot delete your own Administrator account' });
  }

  try {
    const deleteRes = await db.query('DELETE FROM users WHERE id = $1 RETURNING id, first_name, last_name, email', [id]);
    
    if (deleteRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.status(200).json({
      message: 'User deleted successfully',
      user: deleteRes.rows[0]
    });
  } catch (error) {
    console.error('[USER-SERVICE] Delete user error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.listen(PORT, () => {
  console.log(`User & Auth Service running on port ${PORT}`);
});
