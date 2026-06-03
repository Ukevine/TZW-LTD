const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const app = express();
const PORT = process.env.PORT || 5004;

app.use(cors());
app.use(express.json());

// Log middleware
app.use((req, res, next) => {
  console.log(`[NOTIFICATION-SERVICE] ${req.method} ${req.url}`);
  next();
});

// Configure SMTP transporter if host is present
let transporter = null;
const useSMTP = !!process.env.SMTP_HOST;

if (useSMTP) {
  console.log(`[NOTIFICATION-SERVICE] Initializing SMTP mailer: ${process.env.SMTP_HOST}`);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_PORT == '465', // true for 465, false for other ports
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
} else {
  console.log('[NOTIFICATION-SERVICE] SMTP_HOST not configured. Service is running in SIMULATION/CONSOLE LOG mode.');
}

// 1. General Send Email Endpoint
app.post('/api/notifications/send-email', async (req, res) => {
  const { email, subject, text, html } = req.body;

  if (!email || !subject || (!text && !html)) {
    return res.status(400).json({ error: 'Email, Subject, and content (text or html) are required' });
  }

  try {
    if (useSMTP && transporter) {
      const mailOptions = {
        from: process.env.SMTP_FROM || 'noreply@tzw-fire-safety.com',
        to: email,
        subject: subject,
        text: text,
        html: html || text,
      };

      await transporter.sendMail(mailOptions);
      console.log(`[SMTP EMAIL SENT] Success! To: ${email} | Subject: ${subject}`);
    } else {
      // Simulation/Development Log
      console.log('\n========================================================================');
      console.log(`[SIMULATED EMAIL ALERT]`);
      console.log(`TO:      ${email}`);
      console.log(`SUBJECT: ${subject}`);
      console.log('------------------------------------------------------------------------');
      console.log(`TEXT CONTENT:\n${text}`);
      if (html) {
        console.log('------------------------------------------------------------------------');
        console.log(`HTML CONTENT PREVIEW:\n${html.replace(/<[^>]*>/g, '').trim().substring(0, 200)}... (truncated HTML for preview)`);
      }
      console.log('========================================================================\n');
    }

    res.status(200).json({ message: 'Notification sent successfully', simulated: !useSMTP });
  } catch (error) {
    console.error('[NOTIFICATION-SERVICE] Error sending email:', error.message);
    res.status(500).json({ error: 'Failed to send notification email', details: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Notification Service running on port ${PORT}`);
});
