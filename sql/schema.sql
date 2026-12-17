-- SQLite, один проверяемый снимок. Таблицы переиспользуются в каждом build_id в рабочей схеме.
PRAGMA foreign_keys=ON;
CREATE TABLE product(sku TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE account(id TEXT PRIMARY KEY, market TEXT NOT NULL, seller TEXT NOT NULL,
                     UNIQUE(market,seller)) STRICT;
CREATE TABLE listing(account_id TEXT NOT NULL REFERENCES account, id_type TEXT NOT NULL,
  external_id TEXT NOT NULL, sku TEXT NOT NULL REFERENCES product,
  PRIMARY KEY(account_id,id_type,external_id)) STRICT;
CREATE TABLE receipt(id INTEGER PRIMARY KEY, sku TEXT NOT NULL REFERENCES product,
  day TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), unit_cost INTEGER NOT NULL CHECK(unit_cost>=0),
  UNIQUE(id,sku)) STRICT;
CREATE TABLE sale(id INTEGER PRIMARY KEY, sku TEXT NOT NULL REFERENCES product,
  account_id TEXT NOT NULL REFERENCES account, day TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0),
  price INTEGER NOT NULL CHECK(price>0), UNIQUE(id,sku)) STRICT;
CREATE TABLE fee(id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sale,
  kind TEXT NOT NULL CHECK(kind IN ('commission','shipping','ads')), amount INTEGER NOT NULL) STRICT;
CREATE TABLE allocation(sale_id INTEGER NOT NULL, receipt_id INTEGER NOT NULL, sku TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK(qty>0), PRIMARY KEY(sale_id,receipt_id),
  FOREIGN KEY(sale_id,sku) REFERENCES sale(id,sku),
  FOREIGN KEY(receipt_id,sku) REFERENCES receipt(id,sku)) STRICT;
CREATE INDEX sale_date ON sale(day,sku,account_id);
CREATE INDEX receipt_fifo ON receipt(sku,day,id);
CREATE INDEX fee_sale ON fee(sale_id);
CREATE INDEX alloc_receipt ON allocation(receipt_id);
-- Слой для промышленного расширения. В локальном отчёте пуст.
CREATE TABLE return_line(id INTEGER PRIMARY KEY, original_sale INTEGER NOT NULL REFERENCES sale,
  day TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), refund INTEGER NOT NULL,
  disposition TEXT NOT NULL CHECK(disposition IN ('pending','sellable','damaged')), UNIQUE(id,original_sale)) STRICT;
CREATE TABLE returned_part(return_id INTEGER NOT NULL REFERENCES return_line,
  sale_id INTEGER NOT NULL, receipt_id INTEGER NOT NULL, qty INTEGER NOT NULL CHECK(qty>0),
  FOREIGN KEY(return_id,sale_id) REFERENCES return_line(id,original_sale),
  FOREIGN KEY(sale_id,receipt_id) REFERENCES allocation(sale_id,receipt_id),
  PRIMARY KEY(return_id,sale_id,receipt_id)) STRICT;
CREATE TABLE source_version(id INTEGER PRIMARY KEY, account_id TEXT NOT NULL REFERENCES account,
  stream TEXT NOT NULL, source_key TEXT NOT NULL, revision INTEGER NOT NULL,
  effective_on TEXT NOT NULL, recorded_at TEXT NOT NULL, payload_hash TEXT NOT NULL, raw_ref TEXT NOT NULL,
  UNIQUE(account_id,stream,source_key,revision)) STRICT;
CREATE TABLE report_build(id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, policy_version TEXT NOT NULL,
  input_manifest TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('building','checked','rejected','published'))) STRICT;
