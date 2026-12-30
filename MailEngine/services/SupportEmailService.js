import nodemailer from 'nodemailer'

function smtpConfigurationError(message) {
  const error = new Error(message)
  error.name = 'MailConfigurationError'
  return error
}

export function hasSmtpConfiguration() {
  const port = Number(process.env.SMTP_PORT || 587)
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
    process.env.SMTP_USER?.trim() &&
    process.env.SMTP_PASS?.trim() &&
    (process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim()) &&
    Number.isInteger(port) && port > 0 && port <= 65535
  )
}

export default class SupportEmailService {
  constructor({ transporter } = {}) {
    this.transporter = transporter || this.createTransporter()
  }

  createTransporter() {
    const port = Number(process.env.SMTP_PORT || 587)
    const host = process.env.SMTP_HOST?.trim()
    const user = process.env.SMTP_USER?.trim()
    const password = process.env.SMTP_PASS?.trim()
    if (!hasSmtpConfiguration()) {
      throw smtpConfigurationError('La configuración SMTP del POS está incompleta.')
    }

    return nodemailer.createTransport({
      host,
      port,
      secure: (process.env.SMTP_SECURE || String(port === 465)) === 'true',
      requireTLS: (process.env.SMTP_REQUIRE_TLS || String(port === 587)) === 'true',
      auth: { user, pass: password },
      connectionTimeout: 10000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
      tls: { rejectUnauthorized: true }
    })
  }

  sendPasswordRecoveryCode(to, code) {
    return this.sendCode(to, code, 'Código para recuperar el acceso al POS', 'Recupera tu acceso al POS',
      'Usa este código para cambiar la contraseña de tu cuenta:')
  }

  sendRegistrationVerificationCode(to, code) {
    return this.sendCode(to, code, 'Confirma tu correo para dinamicStation', 'Confirma tu correo electrónico',
      'Usa este código para verificar tu correo y activar tu cuenta:')
  }

  sendEmailVerificationCode(to, code) {
    return this.sendCode(to, code, 'Verifica tu correo de dinamicStation', 'Verifica tu correo electrónico',
      'Usa este código para confirmar el correo asociado a tu cuenta:')
  }

  async sendCode(to, code, subject, heading, description) {
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim()
    const fromName = process.env.SMTP_FROM_NAME?.trim() || 'dinamicStation'
    if (!from) {
      throw smtpConfigurationError('La configuración SMTP del POS no tiene remitente.')
    }

    return this.transporter.sendMail({
      from: { name: fromName, address: from },
      to,
      subject,
      text: `${description} ${code}. Vence en 10 minutos. Si no solicitaste este código, puedes ignorar este correo.`,
      html: `<div style="font-family:Arial,sans-serif;color:#17241f;max-width:520px;margin:auto;padding:28px"><h1 style="font-size:22px">${heading}</h1><p>${description}</p><p style="font-size:30px;font-weight:700;letter-spacing:8px;color:#287348">${code}</p><p>El código vence en 10 minutos. Si no solicitaste este código, puedes ignorar este correo.</p></div>`
    })
  }
}
