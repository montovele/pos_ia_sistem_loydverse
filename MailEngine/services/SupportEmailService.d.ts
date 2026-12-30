type MailTransporter = {
  sendMail(message: {
    from: { name: string; address: string };
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<unknown>;
};

export default class SupportEmailService {
  constructor(options?: { transporter?: MailTransporter });
  sendPasswordRecoveryCode(to: string, code: string): Promise<unknown>;
  sendRegistrationVerificationCode(to: string, code: string): Promise<unknown>;
  sendEmailVerificationCode(to: string, code: string): Promise<unknown>;
}

export function hasSmtpConfiguration(): boolean;
