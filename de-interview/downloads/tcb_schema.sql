-- Texas Capital commercial lending warehouse: reference schema (Amazon Redshift syntax)
-- Study notes: a design to explain in an interview, not a copy of any production system.
CREATE SCHEMA IF NOT EXISTS raw;  CREATE SCHEMA IF NOT EXISTS cleansed;
CREATE SCHEMA IF NOT EXISTS curated; CREATE SCHEMA IF NOT EXISTS ctl; CREATE SCHEMA IF NOT EXISTS sec;

-- ===== Control and audit (freshness, reload, SOX evidence) =====
CREATE TABLE ctl.load_watermark (
  source_name VARCHAR(60) PRIMARY KEY, last_watermark_ts TIMESTAMP, last_load_date DATE,
  last_status VARCHAR(10), updated_at TIMESTAMP DEFAULT GETDATE());
CREATE TABLE ctl.load_audit (
  run_id VARCHAR(40), pipeline_name VARCHAR(80), source_file VARCHAR(300), load_date DATE,
  rows_read BIGINT, rows_loaded BIGINT, rows_rejected BIGINT, status VARCHAR(10),
  started_at TIMESTAMP, ended_at TIMESTAMP, run_by VARCHAR(80));

-- ===== Raw: vendor file exactly as received (never edited) =====
CREATE TABLE raw.vendor_payment_file (
  file_name VARCHAR(300), load_date DATE, row_num BIGINT, record VARCHAR(4000));
CREATE TABLE raw.vendor_credit_file (
  file_name VARCHAR(300), load_date DATE, row_num BIGINT, record VARCHAR(4000));

-- ===== Curated =====
CREATE TABLE curated.dim_customer (
  customer_key BIGINT IDENTITY(1,1), customer_id VARCHAR(20), full_name VARCHAR(200),
  date_of_birth DATE, tax_id VARCHAR(11), address_line VARCHAR(200), region_code VARCHAR(10),
  effective_from DATE, effective_to DATE, is_current BOOLEAN)
  DISTSTYLE ALL SORTKEY (customer_id);

CREATE TABLE curated.dim_loan_account (
  loan_key BIGINT IDENTITY(1,1), loan_id VARCHAR(20), customer_key BIGINT, facility_type VARCHAR(30),
  commitment_amt DECIMAL(18,2), initial_funding_amt DECIMAL(18,2), origination_date DATE,
  settlement_date DATE, status_cd VARCHAR(10), region_code VARCHAR(10), business_unit VARCHAR(30))
  DISTSTYLE KEY DISTKEY (loan_key) SORTKEY (loan_id);

CREATE TABLE curated.fact_loan_payment (
  payment_key BIGINT IDENTITY(1,1), loan_key BIGINT, payment_due_date DATE, payment_received_date DATE,
  amount_due DECIMAL(18,2), amount_paid DECIMAL(18,2), days_late INT, payment_status_cd VARCHAR(10),
  load_date DATE)
  DISTSTYLE KEY DISTKEY (loan_key) SORTKEY (payment_received_date);

CREATE TABLE curated.fact_credit_rating (
  rating_key BIGINT IDENTITY(1,1), customer_key BIGINT, rating_cd VARCHAR(10), rating_score INT,
  rating_date DATE, effective_from DATE, effective_to DATE, load_date DATE)
  DISTSTYLE KEY DISTKEY (customer_key) SORTKEY (rating_date);

CREATE TABLE curated.fact_loan_balance_snapshot (   -- periodic snapshot: one row per loan per month end
  snapshot_month_end DATE, loan_key BIGINT, outstanding_balance DECIMAL(18,2),
  available_commitment DECIMAL(18,2), days_past_due INT, delinquency_bucket VARCHAR(10),
  credit_rating_cd VARCHAR(10), load_date DATE)
  DISTSTYLE KEY DISTKEY (loan_key) SORTKEY (snapshot_month_end);

CREATE TABLE curated.fact_loan_lifecycle (          -- accumulating snapshot: one row per loan, updated
  loan_key BIGINT, origination_date DATE, initial_funding_amt DECIMAL(18,2),
  cumulative_paid_amt DECIMAL(18,2), current_balance DECIMAL(18,2), last_payment_date DATE,
  settlement_date DATE)
  DISTSTYLE KEY DISTKEY (loan_key);

-- ===== Entitlements for row-level security =====
CREATE TABLE sec.user_region_entitlement (user_name VARCHAR(80), region_code VARCHAR(10));
