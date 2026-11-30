import { Injectable } from '@nestjs/common';
import type { MenuItem } from '../domain/menu-item.js';
import { Pagination, type Page } from '../domain/pagination.js';
import { EventInventoryRepository } from '../platform/port/event-inventory.repository.js';
import { Transactor } from '../platform/port/transactor.js';

export interface ListEventInventoryInput {
  ticketedEventId: string;
  limit?: number;
  offset?: number;
}

export interface ListEventInventoryResult {
  page: Page<MenuItem>;
  pagination: Pagination;
}

@Injectable()
export class ListEventInventoryUseCase {
  constructor(
    private readonly transactor: Transactor,
    private readonly inventories: EventInventoryRepository,
  ) {}

  async execute(
    input: ListEventInventoryInput,
  ): Promise<ListEventInventoryResult> {
    const pagination = Pagination.of(input.limit, input.offset);
    const page = await this.transactor.run(
      (tx) => this.inventories.listAll(tx, input.ticketedEventId, pagination),
      { readOnly: true },
    );
    return { page, pagination };
  }
}
