const nodemailer = require("nodemailer");
const { logger } = require("../utils/logger");

// Transporter Configuration
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: process.env.SMTP_PORT || 587,
  secure: true,
  auth: {
    user: process.env.NODE_MAILER_USER,
    pass: process.env.NODE_MAILER_PASSWORD,
  },
});

// Email Sending Function
async function sendOtpEmail(workEmail, otp) {
  try {
    const info = await transporter.sendMail({
      from: process.env.NODE_MAILER_USER,
      to: workEmail,
      subject: "Conclavity - OTP Verification",
      text: `Your OTP is: ${otp}`,
    });
    logger.info(`Email sent to ${workEmail}:`, info.messageId);
  } catch (error) {
    logger.error("Email sending failed:" + error);
  }
}

async function sendAlertEmail(workEmail, alert) {
  try {
    const info = await transporter.sendMail({
      from: process.env.NODE_MAILER_USER,
      to: workEmail,
      subject: "Conclavity - Server Alert",
      text: `Server got close with message : ${alert}`,
    });
    logger.info(`Email sent to ${workEmail}:`, info.messageId);
  } catch (error) {
    logger.error("Email sending failed:" + error);
  }
}

module.exports = { sendOtpEmail, sendAlertEmail };