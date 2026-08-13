export function registrationUserMail(name) {
  return {
    subject: "Registration received – Kannambalam Family Tree",
    message: `Hi ${name},\n\nYour registration was received and is pending admin approval.\n\n– Kannambalam Family Tree`,
  };
}

export function registrationAdminMail(name) {
  return {
    subject: "New user registration pending",
    message: `${name} has registered and is awaiting approval.`,
  };
}

export function approvalMail(name) {
  return {
    subject: "Your account is approved – Kannambalam Family Tree",
    message: `Hi ${name},\n\nYour account has been approved. You can now log in.\n\n– Kannambalam Family Tree`,
  };
}

export function rejectionMail(name, reason) {
  return {
    subject: "Your registration was rejected – Kannambalam Family Tree",
    message: `Hi ${name},\n\nYour registration was rejected.\n\nReason:\n${reason}\n\n– Kannambalam Family Tree`,
  };
}

export function resetPasswordMail(name, link) {
  return {
    subject: "Reset your password – Kannambalam Family Tree",
    message: `Hi ${name},\n\nClick the link below to reset your password:\n${link}\n\nThis link expires in 15 minutes.`,
  };
}

