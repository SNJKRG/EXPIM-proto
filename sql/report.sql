-- Параметры :lo, :hi — включительно. Деньги в копейках.
-- Сначала одна строка на продажу в каждом CTE, иначе 2 партии × 3 расхода дадут 6 строк.
WITH selected AS (
  SELECT id,sku,account_id,qty,price FROM sale WHERE day BETWEEN :lo AND :hi
), costs AS (
  SELECT a.sale_id, SUM(a.qty*r.unit_cost) AS cost
  FROM selected s JOIN allocation a ON a.sale_id=s.id JOIN receipt r ON r.id=a.receipt_id
  GROUP BY a.sale_id
), charges AS (
  SELECT f.sale_id, SUM(f.amount) AS expense
  FROM selected s JOIN fee f ON s.id=f.sale_id GROUP BY f.sale_id
), summary AS (
  SELECT s.sku,m.market,SUM(s.qty) AS qty,SUM(s.qty*s.price) AS revenue,
         SUM(c.cost) AS cost,SUM(COALESCE(f.expense,0)) AS expense
  FROM selected s JOIN account m ON m.id=s.account_id
  JOIN costs c ON c.sale_id=s.id LEFT JOIN charges f ON f.sale_id=s.id
  GROUP BY s.sku,m.market
)
SELECT *,revenue-cost-expense AS profit,
       ROUND(100.0*(revenue-cost-expense)/NULLIF(revenue,0),2) AS margin_pct
FROM summary ORDER BY sku,market;
