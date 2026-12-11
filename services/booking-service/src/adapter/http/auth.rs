use std::sync::Arc;

use axum::extract::FromRequestParts;
use axum::http::header::AUTHORIZATION;
use axum::http::request::Parts;
use axum::http::StatusCode;
use axum::Json;
use jsonwebtoken::{decode, Algorithm, Validation};
use serde::Deserialize;
use uuid::Uuid;

use super::dto::ErrorResponse;
use super::handlers::AppState;

#[derive(Deserialize)]
struct Claims {
    sub: String,
    #[allow(dead_code)]
    exp: usize,
}

pub struct AuthUser(pub Uuid);

fn unauthorized() -> (StatusCode, Json<ErrorResponse>) {
    (
        StatusCode::UNAUTHORIZED,
        Json(ErrorResponse {
            error: "invalid or missing bearer token".to_string(),
        }),
    )
}

impl FromRequestParts<Arc<AppState>> for AuthUser {
    type Rejection = (StatusCode, Json<ErrorResponse>);

    async fn from_request_parts(
        parts: &mut Parts,
        state: &Arc<AppState>,
    ) -> Result<Self, Self::Rejection> {
        let header = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(unauthorized)?;

        let token = header.strip_prefix("Bearer ").ok_or_else(unauthorized)?;

        let mut validation = Validation::new(Algorithm::RS256);
        validation.set_issuer(&[state.jwt_issuer.as_str()]);

        let data = decode::<Claims>(token, &state.jwt_decoding_key, &validation)
            .map_err(|_| unauthorized())?;

        let user_id = Uuid::parse_str(&data.claims.sub).map_err(|_| unauthorized())?;

        Ok(AuthUser(user_id))
    }
}

pub struct AdminUser(pub Uuid);

impl FromRequestParts<Arc<AppState>> for AdminUser {
    type Rejection = (StatusCode, Json<ErrorResponse>);

    async fn from_request_parts(
        parts: &mut Parts,
        state: &Arc<AppState>,
    ) -> Result<Self, Self::Rejection> {
        let AuthUser(user_id) = AuthUser::from_request_parts(parts, state).await?;
        if !state.admin_user_ids.contains(&user_id) {
            return Err((
                StatusCode::FORBIDDEN,
                Json(ErrorResponse {
                    error: "admin access required".to_string(),
                }),
            ));
        }
        Ok(AdminUser(user_id))
    }
}
