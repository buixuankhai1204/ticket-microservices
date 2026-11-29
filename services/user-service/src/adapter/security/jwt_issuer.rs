use chrono::{Duration, Utc};
use jsonwebtoken::errors::ErrorKind;
use jsonwebtoken::{crypto, encode, Algorithm, DecodingKey, EncodingKey, Header};
use serde::Serialize;
use uuid::Uuid;

use crate::domain::{TokenIssuer, UserError};

#[derive(Serialize)]
struct Claims {
    iss: String,
    sub: String,
    email: String,
    exp: usize,
}

#[derive(Clone)]
pub struct JwtKeys {
    pub signing: EncodingKey,
    pub verification: DecodingKey,
}

impl JwtKeys {
    pub fn from_pem(private: &[u8], public: &[u8]) -> Result<Self, jsonwebtoken::errors::Error> {
        let keys = Self {
            signing: EncodingKey::from_rsa_pem(private)?,
            verification: DecodingKey::from_rsa_pem(public)?,
        };
        let probe = b"key pair check";
        let signature = crypto::sign(probe, &keys.signing, Algorithm::RS256)?;
        if !crypto::verify(&signature, probe, &keys.verification, Algorithm::RS256)? {
            return Err(ErrorKind::InvalidSignature.into());
        }
        Ok(keys)
    }
}

pub struct JwtTokenIssuer {
    signing_key: EncodingKey,
    ttl: Duration,
    issuer: String,
}

impl JwtTokenIssuer {
    pub fn new(signing_key: EncodingKey, ttl: Duration, issuer: String) -> Self {
        Self {
            signing_key,
            ttl,
            issuer,
        }
    }
}

impl TokenIssuer for JwtTokenIssuer {
    fn issue(&self, user_id: Uuid, email: &str) -> Result<String, UserError> {
        let claims = Claims {
            iss: self.issuer.clone(),
            sub: user_id.to_string(),
            email: email.to_string(),
            exp: (Utc::now() + self.ttl).timestamp() as usize,
        };

        encode(&Header::new(Algorithm::RS256), &claims, &self.signing_key)
            .map_err(|e| UserError::Token(e.to_string()))
    }
}
