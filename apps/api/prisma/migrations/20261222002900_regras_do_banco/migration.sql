-- Regras que o Prisma não sabe escrever no schema.prisma. Por isso, esta migração foi
-- escrita à mão.
--
-- A API também confere estas regras, para responder com uma mensagem clara. O banco é a
-- última barreira: se um erro no código deixar passar um valor impossível, ele recusa.
--
-- CHECK é uma condição que toda linha da tabela precisa cumprir. O nome de cada uma
-- aparece na mensagem de erro, então ele diz qual regra foi quebrada.

-- Compara textos sem os acentos: quem busca "acai" também acha "Açaí".
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Pessoas
ALTER TABLE users
  ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email));

-- Lojas e cardápio
ALTER TABLE stores
  ADD CONSTRAINT stores_delivery_radius_positive CHECK (delivery_radius_km > 0),
  ADD CONSTRAINT stores_min_order_not_negative CHECK (min_order_cents >= 0),
  ADD CONSTRAINT stores_avg_prep_positive CHECK (avg_prep_minutes > 0);

ALTER TABLE opening_hours
  ADD CONSTRAINT opening_hours_weekday_range CHECK (weekday BETWEEN 0 AND 6),
  -- De 00:00 a 23:59, sempre com dois dígitos.
  ADD CONSTRAINT opening_hours_time_format CHECK (
    opens_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND closes_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  ),
  -- Fechar antes de abrir vale (passa da meia-noite). Na mesma hora, não diz nada.
  ADD CONSTRAINT opening_hours_not_empty CHECK (opens_at <> closes_at);

ALTER TABLE menu_items
  ADD CONSTRAINT menu_items_price_positive CHECK (price_cents > 0);

-- Carrinho e pedido
ALTER TABLE cart_items
  ADD CONSTRAINT cart_items_quantity_range CHECK (quantity BETWEEN 1 AND 20);

ALTER TABLE order_items
  ADD CONSTRAINT order_items_quantity_range CHECK (quantity BETWEEN 1 AND 20),
  ADD CONSTRAINT order_items_unit_price_positive CHECK (unit_price_cents > 0);

ALTER TABLE orders
  ADD CONSTRAINT orders_amounts_not_negative CHECK (subtotal_cents >= 0 AND delivery_fee_cents >= 0),
  ADD CONSTRAINT orders_total_matches CHECK (total_cents = subtotal_cents + delivery_fee_cents);

-- Entrega e avaliação
ALTER TABLE deliveries
  ADD CONSTRAINT deliveries_progress_range CHECK (progress BETWEEN 0 AND 100);

ALTER TABLE reviews
  ADD CONSTRAINT reviews_store_rating_range CHECK (store_rating BETWEEN 1 AND 5),
  ADD CONSTRAINT reviews_delivery_rating_range CHECK (delivery_rating BETWEEN 1 AND 5);
