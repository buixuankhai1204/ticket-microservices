use std::sync::Arc;

use uuid::Uuid;

use crate::domain::{Membership, UserError};
use crate::platform::port::{MembershipRepository, Transactor};

pub struct GetMembershipUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
}

impl GetMembershipUseCase {
    pub fn new(
        db: Arc<dyn Transactor>,
        membership_repository: Arc<dyn MembershipRepository>,
    ) -> Self {
        Self {
            db,
            membership_repository,
        }
    }

    pub async fn execute(&self, user_id: Uuid) -> Result<Membership, UserError> {
        let mut tx = self.db.begin_read_only().await?;
        let member = self
            .membership_repository
            .find_member(&mut tx, user_id)
            .await?;
        tx.commit().await?;
        Ok(member.unwrap_or_else(|| Membership::new(user_id)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::Tier;
    use crate::platform::port::testing::FakeDb;
    use crate::platform::port::MockMembershipRepository;

    #[tokio::test]
    async fn a_user_with_no_row_reads_as_bronze_with_no_stars_in_a_read_only_transaction() {
        let db = FakeDb::new();
        let mut repository = MockMembershipRepository::new();
        repository.expect_find_member().returning(|_, _| Ok(None));
        let user_id = Uuid::new_v4();

        let membership = GetMembershipUseCase::new(db.transactor(), Arc::new(repository))
            .execute(user_id)
            .await
            .unwrap();

        assert_eq!(membership.user_id, user_id);
        assert_eq!((membership.balance, membership.qualifying_stars), (0, 0));
        assert_eq!(membership.tier(), Tier::Bronze);
        assert_eq!(db.log().calls(), ["begin_read_only", "commit"]);
    }
}
