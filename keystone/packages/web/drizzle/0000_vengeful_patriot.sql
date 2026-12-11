CREATE TABLE "keystone"."activity" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" integer,
	"message" text NOT NULL,
	"actor" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"unit_id" integer NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"dob" text DEFAULT '' NOT NULL,
	"current_address" text DEFAULT '' NOT NULL,
	"months_at_address" integer DEFAULT 0 NOT NULL,
	"employer" text DEFAULT '' NOT NULL,
	"job_title" text DEFAULT '' NOT NULL,
	"monthly_income" integer DEFAULT 0 NOT NULL,
	"employment_months" integer DEFAULT 0 NOT NULL,
	"prev_landlord" text DEFAULT '' NOT NULL,
	"prev_landlord_phone" text DEFAULT '' NOT NULL,
	"prior_eviction" boolean DEFAULT false NOT NULL,
	"occupants" integer DEFAULT 1 NOT NULL,
	"pets" text DEFAULT '' NOT NULL,
	"references_json" text DEFAULT '[]' NOT NULL,
	"move_in_date" text DEFAULT '' NOT NULL,
	"consent" boolean DEFAULT false NOT NULL,
	"consent_signature" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"score" integer,
	"recommendation" text,
	"notes" text DEFAULT '' NOT NULL,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"property_id" integer,
	"lease_id" integer,
	"name" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"tax_year" integer,
	"file_key" text,
	"content_type" text DEFAULT '' NOT NULL,
	"size" integer DEFAULT 0 NOT NULL,
	"uploaded_by" text DEFAULT '' NOT NULL,
	"shared_with_cpa" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."email_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"to" text NOT NULL,
	"subject" text NOT NULL,
	"kind" text NOT NULL,
	"entity_type" text,
	"entity_id" integer,
	"dedupe_key" text,
	"status" text NOT NULL,
	"provider_id" text,
	"error" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."extractions" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"document_id" integer NOT NULL,
	"doc_type" text DEFAULT 'other' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"data_json" text DEFAULT '{}' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."invites" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"landlord_id" text NOT NULL,
	"role" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"vendor_id" integer,
	"lease_id" integer,
	"accepted_by" text,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "invites_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "keystone"."invoices" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"vendor_id" integer NOT NULL,
	"request_id" integer,
	"property_id" integer NOT NULL,
	"number" text NOT NULL,
	"amount" integer NOT NULL,
	"category" text DEFAULT 'repairs' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"line_items_json" text DEFAULT '[]' NOT NULL,
	"attachment_key" text,
	"attachment_name" text,
	"status" text DEFAULT 'submitted' NOT NULL,
	"approvals_json" text DEFAULT '[]' NOT NULL,
	"due_date" text DEFAULT '' NOT NULL,
	"paid_at" text,
	"paid_method" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."leases" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"unit_id" integer NOT NULL,
	"application_id" integer,
	"tenant_user_id" text,
	"tenant_name" text NOT NULL,
	"tenant_email" text NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text NOT NULL,
	"rent" integer NOT NULL,
	"deposit" integer DEFAULT 0 NOT NULL,
	"due_day" integer DEFAULT 1 NOT NULL,
	"late_fee" integer DEFAULT 5000 NOT NULL,
	"grace_days" integer DEFAULT 5 NOT NULL,
	"clauses" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"sign_method" text DEFAULT 'esign' NOT NULL,
	"tenant_signature" text,
	"tenant_signature_type" text,
	"tenant_signed_at" timestamp with time zone,
	"tenant_sign_ip" text,
	"landlord_signature" text,
	"landlord_signature_type" text,
	"landlord_signed_at" timestamp with time zone,
	"invite_code" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."maintenance_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"unit_id" integer NOT NULL,
	"lease_id" integer,
	"submitted_by" text DEFAULT '' NOT NULL,
	"submitted_by_role" text DEFAULT 'landlord' NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" text DEFAULT 'general' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"vendor_id" integer,
	"scheduled_for" text,
	"entry_permission" boolean DEFAULT true NOT NULL,
	"photos_json" text DEFAULT '[]' NOT NULL,
	"vendor_notes" text DEFAULT '' NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"lease_id" integer NOT NULL,
	"amount" integer NOT NULL,
	"method" text NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"paid_at" text NOT NULL,
	"status" text DEFAULT 'reported' NOT NULL,
	"reported_by" text DEFAULT 'landlord' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."portfolios" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"role" text DEFAULT 'landlord' NOT NULL,
	"landlord_id" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"plan" text DEFAULT 'essentials' NOT NULL,
	"billing_cycle" text DEFAULT 'annual' NOT NULL,
	"approval_threshold" integer DEFAULT 100000 NOT NULL,
	"default_late_fee" integer DEFAULT 5000 NOT NULL,
	"default_grace_days" integer DEFAULT 5 NOT NULL,
	"reminders_enabled" boolean DEFAULT true NOT NULL,
	"reminder_days" integer DEFAULT 3 NOT NULL,
	"notify_emails" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."properties" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"portfolio_id" integer,
	"name" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"state" text DEFAULT '' NOT NULL,
	"zip" text DEFAULT '' NOT NULL,
	"type" text DEFAULT 'single_family' NOT NULL,
	"purchase_price" integer DEFAULT 0 NOT NULL,
	"current_value" integer DEFAULT 0 NOT NULL,
	"land_pct" integer DEFAULT 20 NOT NULL,
	"placed_in_service" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."rent_charges" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"lease_id" integer NOT NULL,
	"period" text NOT NULL,
	"due_date" text NOT NULL,
	"type" text DEFAULT 'rent' NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."screening_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"provider" text DEFAULT 'TransUnion SmartMove (sandbox)' NOT NULL,
	"credit_score" integer NOT NULL,
	"credit_band" text NOT NULL,
	"eviction_records" integer DEFAULT 0 NOT NULL,
	"criminal_records" integer DEFAULT 0 NOT NULL,
	"collections" integer DEFAULT 0 NOT NULL,
	"income_verified" boolean DEFAULT false NOT NULL,
	"verified_income" integer DEFAULT 0 NOT NULL,
	"risk_level" text NOT NULL,
	"breakdown_json" text DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."tax_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"tax_year" integer NOT NULL,
	"filing_status" text DEFAULT '' NOT NULL,
	"w2_json" text DEFAULT '[]' NOT NULL,
	"na_json" text DEFAULT '[]' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"property_id" integer,
	"date" text NOT NULL,
	"amount" integer NOT NULL,
	"type" text NOT NULL,
	"category" text NOT NULL,
	"payee" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"source_id" integer,
	"account" text DEFAULT 'Operating' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."units" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"property_id" integer NOT NULL,
	"name" text NOT NULL,
	"beds" integer DEFAULT 1 NOT NULL,
	"baths" integer DEFAULT 1 NOT NULL,
	"sqft" integer DEFAULT 0 NOT NULL,
	"rent" integer DEFAULT 0 NOT NULL,
	"deposit" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'vacant' NOT NULL,
	"listing_title" text DEFAULT '' NOT NULL,
	"listing_description" text DEFAULT '' NOT NULL,
	"available_date" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."vendors" (
	"id" serial PRIMARY KEY NOT NULL,
	"landlord_id" text NOT NULL,
	"user_id" text,
	"name" text NOT NULL,
	"company" text DEFAULT '' NOT NULL,
	"trade" text DEFAULT 'general' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"tax_id_last4" text DEFAULT '' NOT NULL,
	"w9_on_file" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keystone"."session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "keystone"."user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "keystone"."verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "keystone"."account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "keystone"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keystone"."session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "keystone"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "keystone"."account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "keystone"."session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "keystone"."verification" USING btree ("identifier");