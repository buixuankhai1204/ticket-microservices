mod http_gateway;
mod log_mailer;
mod smtp_mailer;
mod stub_gateway;

pub use http_gateway::HttpEmailGateway;
pub use log_mailer::LogMailer;
pub use smtp_mailer::{SmtpMailer, SmtpSettings, SmtpTls};
pub use stub_gateway::StubEmailGateway;
