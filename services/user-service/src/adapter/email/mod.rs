mod http_gateway;
mod log_mailer;
mod stub_gateway;

pub use http_gateway::HttpEmailGateway;
pub use log_mailer::LogMailer;
pub use stub_gateway::StubEmailGateway;
