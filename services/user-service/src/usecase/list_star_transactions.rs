use std::sync::Arc;

use uuid::Uuid;

use crate::domain::{Pagination, StarTransaction, UserError};
use crate::platform::port::{MembershipRepository, Transactor};

pub struct ListStarTransactionsUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
}

impl ListStarTransactionsUseCase {
    pub fn new(
        db: Arc<dyn Transactor>,
        membership_repository: Arc<dyn MembershipRepository>,
    ) -> Self {
        Self {
            db,
            membership_repository,
        }
    }

    pub async fn execute(
        &self,
        user_id: Uuid,
        pagination: Pagination,
    ) -> Result<(Vec<StarTransaction>, i64), UserError> {
        let mut tx = self.db.begin_read_only().await?;
        let page = self
            .membership_repository
            .list_transactions(&mut tx, user_id, pagination)
            .await?;
        tx.commit().await?;
        Ok(page)
    }
}
