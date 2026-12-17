-- Независимый SQL-расчёт FIFO для сверки с императивной очередью.
-- Отрезки (end - qty, end] в порядковой нумерации единиц товара.
WITH incoming AS (
  SELECT *, SUM(qty) OVER(PARTITION BY sku ORDER BY day,id ROWS UNBOUNDED PRECEDING) AS hi
  FROM receipt
), outgoing AS (
  SELECT *, SUM(qty) OVER(PARTITION BY sku ORDER BY day,id ROWS UNBOUNDED PRECEDING) AS hi
  FROM sale
)
INSERT INTO allocation(sale_id,receipt_id,sku,qty)
SELECT s.id,r.id,s.sku,MIN(s.hi,r.hi)-MAX(s.hi-s.qty,r.hi-r.qty)
FROM outgoing s JOIN incoming r ON s.sku=r.sku AND r.day<=s.day
 AND r.hi>s.hi-s.qty AND s.hi>r.hi-r.qty;
-- Неполное покрытие продажи проверяет вызывающий код. Дефицит блокирует отчёт.
