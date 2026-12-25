package usecase_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

func TestGetPaymentReadsInAReadOnlyTransactionAndHidesAnotherUsersPayment(t *testing.T) {
	owner := uuid.New()
	p := domain.Payment{ID: uuid.New(), UserID: owner}

	tests := []struct {
		name string
		who  uuid.UUID
		want error
	}{
		{"the owner", owner, nil},
		{"someone else", uuid.New(), domain.ErrNotFound},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			db := &FakeDB{}
			repo := NewMockRepository(gomock.NewController(t))
			repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)
			_, err := usecase.NewGetPaymentUseCase(db, repo).Execute(context.Background(), tc.who, p.ID)
			if !errors.Is(err, tc.want) || !db.ReadOnly() {
				t.Fatalf("err %v readOnly %v", err, db.ReadOnly())
			}
		})
	}
}

func TestListPaymentsAsksTheRepositoryForTheCallersRowsOnly(t *testing.T) {
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	user, booking := uuid.New(), uuid.New()
	page := domain.Pagination{Limit: 5, Offset: 10}
	repo.EXPECT().ListPayments(gomock.Any(), gomock.Any(), user, &booking, page).Return([]domain.Payment{{ID: uuid.New()}}, 11, nil)

	got, total, err := usecase.NewListPaymentsUseCase(db, repo).Execute(context.Background(), user, &booking, page)
	if err != nil || len(got) != 1 || total != 11 || !db.ReadOnly() || !db.Committed() {
		t.Fatalf("got %d total %d err %v", len(got), total, err)
	}
}
