const nodemailer = require("nodemailer");
const { logger } = require("../utils/logger");

console.log('got these ', process.env.SMTP_HOST, process.env.SMTP_PORT, process.env.NODE_MAILER_USER, process.env.NODE_MAILER_PASSWORD)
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

module.exports = { sendOtpEmail };