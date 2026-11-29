ALTER TABLE `payment_orders` ADD `refund_status` text;--> statement-breakpoint
ALTER TABLE `payment_orders` ADD `refund_reason` text;--> statement-breakpoint
ALTER TABLE `payment_orders` ADD `refunded_at` integer;--> statement-breakpoint
CREATE INDEX `payment_orders_refund_idx` ON `payment_orders` (`club_id`,`refund_status`);