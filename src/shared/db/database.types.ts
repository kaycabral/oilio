
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "agenda_blocks": {
                  Row: {
                    "block": NonNullable<Json>,"created_at": string,"id": string,"kind": string,"member_id": string | null,"member_operation_id": string | null,"org_id": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "block": NonNullable<Json>,"created_at": string,"id": string,"kind": string,"member_id"?: string | null,"member_operation_id"?: string | null,"org_id": string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "block"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"kind"?: string,"member_id"?: string | null,"member_operation_id"?: string | null,"org_id"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agenda_blocks_member_id_fk"
      columns: ["org_id","member_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "agenda_blocks_member_operation_id_fk"
      columns: ["org_id","member_operation_id"]
isOneToOne: false
      referencedRelation: "member_operations"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "agenda_blocks_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "agenda_blocks_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "attribution": Json | null,"cancellation_policy_snapshot": Json | null,"channel": string,"commission_snapshot": Json | null,"created_at": string,"customer_id": string,"customer_user_id": string,"end_at": string,"ended_at": string | null,"id": string,"member_id": string,"member_operation_id": string,"member_operator_user_id": string | null,"org_id": string,"service_duration_minutes_snapshot": number,"service_id": string,"service_price_cents_snapshot": number,"start_at": string,"status": string,"tracking": Json | null,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attribution"?: Json | null,"cancellation_policy_snapshot"?: Json | null,"channel"?: string,"commission_snapshot"?: Json | null,"created_at": string,"customer_id": string,"customer_user_id": string,"end_at": string,"ended_at"?: string | null,"id": string,"member_id": string,"member_operation_id": string,"member_operator_user_id"?: string | null,"org_id": string,"service_duration_minutes_snapshot": number,"service_id": string,"service_price_cents_snapshot": number,"start_at": string,"status": string,"tracking"?: Json | null,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "attribution"?: Json | null,"cancellation_policy_snapshot"?: Json | null,"channel"?: string,"commission_snapshot"?: Json | null,"created_at"?: string,"customer_id"?: string,"customer_user_id"?: string,"end_at"?: string,"ended_at"?: string | null,"id"?: string,"member_id"?: string,"member_operation_id"?: string,"member_operator_user_id"?: string | null,"org_id"?: string,"service_duration_minutes_snapshot"?: number,"service_id"?: string,"service_price_cents_snapshot"?: number,"start_at"?: string,"status"?: string,"tracking"?: Json | null,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_customer_id_fk"
      columns: ["org_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "appointments_customer_user_id_fkey"
      columns: ["customer_user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "appointments_member_id_fk"
      columns: ["org_id","member_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "appointments_member_operation_id_fk"
      columns: ["org_id","member_operation_id"]
isOneToOne: false
      referencedRelation: "member_operations"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "appointments_member_operator_user_id_fkey"
      columns: ["member_operator_user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "appointments_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "appointments_service_id_fk"
      columns: ["org_id","service_id"]
isOneToOne: false
      referencedRelation: "catalog_items"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "appointments_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"cash_movements": {
                  Row: {
                    "amount_cents": number,"created_at": string,"description": string | null,"direction": string,"expense_category_id": string | null,"id": string,"kind": string,"order_id": string | null,"org_id": string,"payment_method": string | null,"recorded_by_uid": string,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at": string,"description"?: string | null,"direction": string,"expense_category_id"?: string | null,"id": string,"kind": string,"order_id"?: string | null,"org_id": string,"payment_method"?: string | null,"recorded_by_uid": string,"unit_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"description"?: string | null,"direction"?: string,"expense_category_id"?: string | null,"id"?: string,"kind"?: string,"order_id"?: string | null,"org_id"?: string,"payment_method"?: string | null,"recorded_by_uid"?: string,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_movements_order_id_fk"
      columns: ["org_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "cash_movements_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "cash_movements_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"catalog_items": {
                  Row: {
                    "active": boolean,"archived_at": string | null,"category_id": string | null,"cest": string | null,"code": string,"commission": Json | null,"commission_min_total_cents": number | null,"created_at": string,"duration_minutes": number | null,"fiscal": Json | null,"gtin14": string | null,"id": string,"kind": string,"measure_unit": string,"name": string,"ncm": string | null,"org_id": string,"price_cents": number,"price_visibility": string,"public_visible": boolean,"required_resources": Json | null,"sku": string | null,"unit_id": string,"unit_stock": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active": boolean,"archived_at"?: string | null,"category_id"?: string | null,"cest"?: string | null,"code"?: string,"commission"?: Json | null,"commission_min_total_cents"?: number | null,"created_at": string,"duration_minutes"?: number | null,"fiscal"?: Json | null,"gtin14"?: string | null,"id": string,"kind": string,"measure_unit"?: string,"name": string,"ncm"?: string | null,"org_id": string,"price_cents": number,"price_visibility": string,"public_visible": boolean,"required_resources"?: Json | null,"sku"?: string | null,"unit_id": string,"unit_stock"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"archived_at"?: string | null,"category_id"?: string | null,"cest"?: string | null,"code"?: string,"commission"?: Json | null,"commission_min_total_cents"?: number | null,"created_at"?: string,"duration_minutes"?: number | null,"fiscal"?: Json | null,"gtin14"?: string | null,"id"?: string,"kind"?: string,"measure_unit"?: string,"name"?: string,"ncm"?: string | null,"org_id"?: string,"price_cents"?: number,"price_visibility"?: string,"public_visible"?: boolean,"required_resources"?: Json | null,"sku"?: string | null,"unit_id"?: string,"unit_stock"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "catalog_items_category_id_fk"
      columns: ["org_id","unit_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["org_id","unit_id","id"]
    },{
      foreignKeyName: "catalog_items_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "active": boolean,"archived_at": string | null,"color": string | null,"created_at": string,"icon": string | null,"id": string,"name": string,"org_id": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active": boolean,"archived_at"?: string | null,"color"?: string | null,"created_at": string,"icon"?: string | null,"id": string,"name": string,"org_id": string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"icon"?: string | null,"id"?: string,"name"?: string,"org_id"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "categories_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"charges": {
                  Row: {
                    "amount_cents": number,"attempts": number,"created_at": string,"customer_id": string,"due_date": string,"failed_at": string | null,"failure_reason": string | null,"id": string,"last_actor_uid": string | null,"org_id": string,"paid_at": string | null,"period_end_at": string,"period_start_at": string,"refunded_at": string | null,"status": string,"subscription_id": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"attempts": number,"created_at": string,"customer_id": string,"due_date": string,"failed_at"?: string | null,"failure_reason"?: string | null,"id": string,"last_actor_uid"?: string | null,"org_id": string,"paid_at"?: string | null,"period_end_at": string,"period_start_at": string,"refunded_at"?: string | null,"status": string,"subscription_id": string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"attempts"?: number,"created_at"?: string,"customer_id"?: string,"due_date"?: string,"failed_at"?: string | null,"failure_reason"?: string | null,"id"?: string,"last_actor_uid"?: string | null,"org_id"?: string,"paid_at"?: string | null,"period_end_at"?: string,"period_start_at"?: string,"refunded_at"?: string | null,"status"?: string,"subscription_id"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "charges_customer_id_fk"
      columns: ["org_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "charges_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "charges_subscription_id_fk"
      columns: ["org_id","subscription_id"]
isOneToOne: false
      referencedRelation: "subscriptions"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "charges_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"client_funnel_events": {
                  Row: {
                    "actor_id": string | null,"campaign": string | null,"customer_id": string | null,"event": string,"fields_filled": Json | null,"from_invite": string | null,"id": number,"intent": string | null,"medium": string | null,"org_id": string,"source": string | null,"ts": string,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"campaign"?: string | null,"customer_id"?: string | null,"event": string,"fields_filled"?: Json | null,"from_invite"?: string | null,"id"?: never,"intent"?: string | null,"medium"?: string | null,"org_id": string,"source"?: string | null,"ts": string,"unit_id"?: string | null
                  }
                  Update: {
                    "actor_id"?: string | null,"campaign"?: string | null,"customer_id"?: string | null,"event"?: string,"fields_filled"?: Json | null,"from_invite"?: string | null,"id"?: never,"intent"?: string | null,"medium"?: string | null,"org_id"?: string,"source"?: string | null,"ts"?: string,"unit_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"commissions": {
                  Row: {
                    "amount_cents": number,"attributed_member_name": string,"attributed_user_id": string,"commission_kind": string,"commission_value": number,"created_at": string,"id": string,"item_kind": string,"item_name": string,"item_total_cents": number,"liquidation_status": string,"order_id": string,"order_item_id": string,"org_id": string,"paid_at": string | null,"payment_proof": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"attributed_member_name": string,"attributed_user_id": string,"commission_kind": string,"commission_value": number,"created_at": string,"id": string,"item_kind": string,"item_name": string,"item_total_cents": number,"liquidation_status": string,"order_id": string,"order_item_id": string,"org_id": string,"paid_at"?: string | null,"payment_proof"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"attributed_member_name"?: string,"attributed_user_id"?: string,"commission_kind"?: string,"commission_value"?: number,"created_at"?: string,"id"?: string,"item_kind"?: string,"item_name"?: string,"item_total_cents"?: number,"liquidation_status"?: string,"order_id"?: string,"order_item_id"?: string,"org_id"?: string,"paid_at"?: string | null,"payment_proof"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "commissions_attributed_user_id_fkey"
      columns: ["attributed_user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "commissions_order_id_fk"
      columns: ["org_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "commissions_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"company_registry_cache": {
                  Row: {
                    "checked_at": string,"cnpj": string,"result": NonNullable<Json>,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"cnpj": string,"result": NonNullable<Json>,"state": string
                  }
                  Update: {
                    "checked_at"?: string,"cnpj"?: string,"result"?: NonNullable<Json>,"state"?: string
                  }
                  Relationships: [
                    
                  ]
                },"customers": {
                  Row: {
                    "acquisition": Json | null,"archived_at": string | null,"claim_expires_at": string | null,"claim_token_hash": string | null,"created_at": string,"deactivated_at": string | null,"home_unit_id": string | null,"id": string,"org_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acquisition"?: Json | null,"archived_at"?: string | null,"claim_expires_at"?: string | null,"claim_token_hash"?: string | null,"created_at": string,"deactivated_at"?: string | null,"home_unit_id"?: string | null,"id": string,"org_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "acquisition"?: Json | null,"archived_at"?: string | null,"claim_expires_at"?: string | null,"claim_token_hash"?: string | null,"created_at"?: string,"deactivated_at"?: string | null,"home_unit_id"?: string | null,"id"?: string,"org_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_home_unit_fk"
      columns: ["org_id","home_unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "customers_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "customers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    }
                  ]
                },"data_imports": {
                  Row: {
                    "applied_at": string | null,"created_at": string,"created_by": string,"details_done": number,"details_total": number | null,"entity": string,"failure": string | null,"home_unit_id": string | null,"id": string,"org_id": string,"plan": Json | null,"source": string,"status": string,"summary": NonNullable<Json>,"token_secret_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string | null,"created_at"?: string,"created_by": string,"details_done"?: number,"details_total"?: number | null,"entity": string,"failure"?: string | null,"home_unit_id"?: string | null,"id": string,"org_id": string,"plan"?: Json | null,"source": string,"status": string,"summary": NonNullable<Json>,"token_secret_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "applied_at"?: string | null,"created_at"?: string,"created_by"?: string,"details_done"?: number,"details_total"?: number | null,"entity"?: string,"failure"?: string | null,"home_unit_id"?: string | null,"id"?: string,"org_id"?: string,"plan"?: Json | null,"source"?: string,"status"?: string,"summary"?: NonNullable<Json>,"token_secret_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "data_imports_org_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"difal_state_rates": {
                  Row: {
                    "fcp_rate": number,"internal_rate": number,"reviewed_on": string,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fcp_rate"?: number,"internal_rate": number,"reviewed_on"?: string,"state": string
                  }
                  Update: {
                    "fcp_rate"?: number,"internal_rate"?: number,"reviewed_on"?: string,"state"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fiscal_difal_rates": {
                  Row: {
                    "base_rule": string,"fcp_rate": number,"fcp_source_url": string | null,"id": number,"internal_rate": number,"note": string | null,"reviewed_on": string,"source_url": string | null,"uf": string,"valid_from": string | null,"valid_to": string | null,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "base_rule"?: string,"fcp_rate"?: number,"fcp_source_url"?: string | null,"id"?: never,"internal_rate": number,"note"?: string | null,"reviewed_on": string,"source_url"?: string | null,"uf": string,"valid_from"?: string | null,"valid_to"?: string | null,"verified"?: boolean
                  }
                  Update: {
                    "base_rule"?: string,"fcp_rate"?: number,"fcp_source_url"?: string | null,"id"?: never,"internal_rate"?: number,"note"?: string | null,"reviewed_on"?: string,"source_url"?: string | null,"uf"?: string,"valid_from"?: string | null,"valid_to"?: string | null,"verified"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"fiscal_documents": {
                  Row: {
                    "access_key": string | null,"attempt_started_at": string | null,"authorized_at": string | null,"buyer_tax_id": string | null,"cancel_protocol": string | null,"cancel_reason": string | null,"cancel_started_at": string | null,"cancel_xml": string | null,"cancelled_at": string | null,"contingency_rejected_at": string | null,"contingency_since": string | null,"created_at": string,"created_by": string | null,"danfe_html": string | null,"emission_type": number,"environment": string,"id": string,"model": number,"next_retry_at": string | null,"number": number,"number_burned_at": string | null,"order_id": string,"org_id": string,"original_access_key": string | null,"original_xml": string | null,"protocol": string | null,"retry_attempts": number,"series": number,"status": string,"status_code": number | null,"status_message": string | null,"taxation": Json | null,"total_cents": number | null,"unit_id": string,"updated_at": string,"xml": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_key"?: string | null,"attempt_started_at"?: string | null,"authorized_at"?: string | null,"buyer_tax_id"?: string | null,"cancel_protocol"?: string | null,"cancel_reason"?: string | null,"cancel_started_at"?: string | null,"cancel_xml"?: string | null,"cancelled_at"?: string | null,"contingency_rejected_at"?: string | null,"contingency_since"?: string | null,"created_at"?: string,"created_by"?: string | null,"danfe_html"?: string | null,"emission_type"?: number,"environment": string,"id"?: string,"model"?: number,"next_retry_at"?: string | null,"number": number,"number_burned_at"?: string | null,"order_id": string,"org_id": string,"original_access_key"?: string | null,"original_xml"?: string | null,"protocol"?: string | null,"retry_attempts"?: number,"series": number,"status"?: string,"status_code"?: number | null,"status_message"?: string | null,"taxation"?: Json | null,"total_cents"?: number | null,"unit_id": string,"updated_at"?: string,"xml"?: string | null
                  }
                  Update: {
                    "access_key"?: string | null,"attempt_started_at"?: string | null,"authorized_at"?: string | null,"buyer_tax_id"?: string | null,"cancel_protocol"?: string | null,"cancel_reason"?: string | null,"cancel_started_at"?: string | null,"cancel_xml"?: string | null,"cancelled_at"?: string | null,"contingency_rejected_at"?: string | null,"contingency_since"?: string | null,"created_at"?: string,"created_by"?: string | null,"danfe_html"?: string | null,"emission_type"?: number,"environment"?: string,"id"?: string,"model"?: number,"next_retry_at"?: string | null,"number"?: number,"number_burned_at"?: string | null,"order_id"?: string,"org_id"?: string,"original_access_key"?: string | null,"original_xml"?: string | null,"protocol"?: string | null,"retry_attempts"?: number,"series"?: number,"status"?: string,"status_code"?: number | null,"status_message"?: string | null,"taxation"?: Json | null,"total_cents"?: number | null,"unit_id"?: string,"updated_at"?: string,"xml"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fiscal_documents_order_fk"
      columns: ["org_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "fiscal_documents_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"fiscal_ncm_changes": {
                  Row: {
                    "change": string,"code": string,"description": string | null,"detected_at": string,"id": number,"previous_description": string | null,"source_version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "change": string,"code": string,"description"?: string | null,"detected_at"?: string,"id"?: never,"previous_description"?: string | null,"source_version": string
                  }
                  Update: {
                    "change"?: string,"code"?: string,"description"?: string | null,"detected_at"?: string,"id"?: never,"previous_description"?: string | null,"source_version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fiscal_ncm_codes": {
                  Row: {
                    "code": string,"description": string,"removed_at": string | null,"start_act": string | null,"updated_at": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description": string,"removed_at"?: string | null,"start_act"?: string | null,"updated_at"?: string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "code"?: string,"description"?: string,"removed_at"?: string | null,"start_act"?: string | null,"updated_at"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"fiscal_number_voids": {
                  Row: {
                    "created_at": string,"created_by": string | null,"environment": string,"first_number": number,"id": string,"last_number": number,"model": number,"org_id": string,"protocol": string,"reason": string,"series": number,"unit_id": string,"xml": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"environment": string,"first_number": number,"id"?: string,"last_number": number,"model"?: number,"org_id": string,"protocol": string,"reason": string,"series": number,"unit_id": string,"xml": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"environment"?: string,"first_number"?: number,"id"?: string,"last_number"?: number,"model"?: number,"org_id"?: string,"protocol"?: string,"reason"?: string,"series"?: number,"unit_id"?: string,"xml"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fiscal_number_voids_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"fiscal_reference_datasets": {
                  Row: {
                    "change_frequency": string,"format": string,"key": string,"kind": string,"last_sync_status": string | null,"last_synced_at": string | null,"last_verified_on": string | null,"name": string,"next_review_on": string | null,"note": string | null,"overdue_since": string | null,"owner": string,"review_interval": string,"source": string,"source_hash": string | null,"source_url": string,"source_version": string | null,"updated_at": string,"used_in": string
                  }
                  ComputedFields: never
                  Insert: {
                    "change_frequency": string,"format": string,"key": string,"kind": string,"last_sync_status"?: string | null,"last_synced_at"?: string | null,"last_verified_on"?: string | null,"name": string,"next_review_on"?: never,"note"?: string | null,"overdue_since"?: string | null,"owner": string,"review_interval": string,"source": string,"source_hash"?: string | null,"source_url": string,"source_version"?: string | null,"updated_at"?: string,"used_in": string
                  }
                  Update: {
                    "change_frequency"?: string,"format"?: string,"key"?: string,"kind"?: string,"last_sync_status"?: string | null,"last_synced_at"?: string | null,"last_verified_on"?: string | null,"name"?: string,"next_review_on"?: never,"note"?: string | null,"overdue_since"?: string | null,"owner"?: string,"review_interval"?: string,"source"?: string,"source_hash"?: string | null,"source_url"?: string,"source_version"?: string | null,"updated_at"?: string,"used_in"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fiscal_reference_events": {
                  Row: {
                    "created_at": string,"dataset_key": string,"detail": NonNullable<Json>,"id": number,"kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dataset_key": string,"detail"?: NonNullable<Json>,"id"?: never,"kind": string
                  }
                  Update: {
                    "created_at"?: string,"dataset_key"?: string,"detail"?: NonNullable<Json>,"id"?: never,"kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fiscal_reference_events_dataset_key_fkey"
      columns: ["dataset_key"]
isOneToOne: false
      referencedRelation: "fiscal_reference_datasets"
      referencedColumns: ["key"]
    }
                  ]
                },"fiscal_st_rules": {
                  Row: {
                    "cest": string,"description": string,"ncm_prefixes": (string)[],"reviewed_on": string,"segment": string,"source_url": string,"uf": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cest": string,"description": string,"ncm_prefixes": (string)[],"reviewed_on": string,"segment": string,"source_url": string,"uf": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "cest"?: string,"description"?: string,"ncm_prefixes"?: (string)[],"reviewed_on"?: string,"segment"?: string,"source_url"?: string,"uf"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"fixed_cost_overrides": {
                  Row: {
                    "amount_cents": number,"created_at": string,"id": string,"month": string,"org_id": string,"series_id": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at": string,"id": string,"month": string,"org_id": string,"series_id": string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"id"?: string,"month"?: string,"org_id"?: string,"series_id"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fixed_cost_overrides_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "fixed_cost_overrides_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"fixed_costs": {
                  Row: {
                    "amount_cents": number,"archived_at": string | null,"category": string,"created_at": string,"effective_from": string,"effective_to": string | null,"id": string,"name": string,"org_id": string,"series_id": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"archived_at"?: string | null,"category": string,"created_at": string,"effective_from": string,"effective_to"?: string | null,"id": string,"name": string,"org_id": string,"series_id": string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"archived_at"?: string | null,"category"?: string,"created_at"?: string,"effective_from"?: string,"effective_to"?: string | null,"id"?: string,"name"?: string,"org_id"?: string,"series_id"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fixed_costs_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "fixed_costs_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"free_quotas": {
                  Row: {
                    "max_count": number,"quota": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "max_count": number,"quota": string,"updated_at"?: string
                  }
                  Update: {
                    "max_count"?: number,"quota"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"goals": {
                  Row: {
                    "created_at": string,"id": string,"org_id": string,"period": string,"target_cents": number,"type": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at": string,"id": string,"org_id": string,"period": string,"target_cents": number,"type": string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"org_id"?: string,"period"?: string,"target_cents"?: number,"type"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goals_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "goals_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"ibge_cities": {
                  Row: {
                    "code": string,"name": string,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"name": string,"state": string
                  }
                  Update: {
                    "code"?: string,"name"?: string,"state"?: string
                  }
                  Relationships: [
                    
                  ]
                },"import_links": {
                  Row: {
                    "created_at": string,"entity": string,"external_id": string,"import_id": string,"local_id": string,"org_id": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"entity": string,"external_id": string,"import_id": string,"local_id": string,"org_id": string,"source": string
                  }
                  Update: {
                    "created_at"?: string,"entity"?: string,"external_id"?: string,"import_id"?: string,"local_id"?: string,"org_id"?: string,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_links_import_fk"
      columns: ["org_id","import_id"]
isOneToOne: false
      referencedRelation: "data_imports"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"inbound_dfe_state": {
                  Row: {
                    "cnpj": string,"created_at": string,"last_cstat": number | null,"last_error": string | null,"last_message": string | null,"last_synced_at": string | null,"max_nsu": string,"next_allowed_at": string,"org_id": string,"running_until": string | null,"ult_nsu": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cnpj": string,"created_at"?: string,"last_cstat"?: number | null,"last_error"?: string | null,"last_message"?: string | null,"last_synced_at"?: string | null,"max_nsu"?: string,"next_allowed_at"?: string,"org_id": string,"running_until"?: string | null,"ult_nsu"?: string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "cnpj"?: string,"created_at"?: string,"last_cstat"?: number | null,"last_error"?: string | null,"last_message"?: string | null,"last_synced_at"?: string | null,"max_nsu"?: string,"next_allowed_at"?: string,"org_id"?: string,"running_until"?: string | null,"ult_nsu"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inbound_dfe_state_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: true
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"inbound_fiscal_document_items": {
                  Row: {
                    "cest": string | null,"cfop": string | null,"created_at": string,"description": string,"document_id": string,"gtin": string | null,"line": number,"ncm": string | null,"org_id": string,"quantity": number,"supplier_code": string,"total_cents": number,"unit": string,"unit_value": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cest"?: string | null,"cfop"?: string | null,"created_at"?: string,"description"?: string,"document_id": string,"gtin"?: string | null,"line": number,"ncm"?: string | null,"org_id": string,"quantity"?: number,"supplier_code"?: string,"total_cents"?: number,"unit"?: string,"unit_value"?: number,"updated_at"?: string
                  }
                  Update: {
                    "cest"?: string | null,"cfop"?: string | null,"created_at"?: string,"description"?: string,"document_id"?: string,"gtin"?: string | null,"line"?: number,"ncm"?: string | null,"org_id"?: string,"quantity"?: number,"supplier_code"?: string,"total_cents"?: number,"unit"?: string,"unit_value"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inbound_fiscal_document_items_document_fk"
      columns: ["org_id","document_id"]
isOneToOne: false
      referencedRelation: "inbound_fiscal_documents"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"inbound_fiscal_documents": {
                  Row: {
                    "access_key": string,"created_at": string,"id": string,"issued_at": string | null,"issuer_cnpj": string | null,"issuer_name": string,"kind": string,"manifest_code": number | null,"manifest_message": string | null,"manifest_protocol": string | null,"manifest_registered_at": string | null,"manifest_requested_at": string | null,"manifest_requested_by": string | null,"manifest_status": string,"nsu": string,"org_id": string,"protocol": string | null,"sefaz_situation": string,"total_cents": number,"unit_id": string,"updated_at": string,"xml_gzip": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_key": string,"created_at"?: string,"id"?: string,"issued_at"?: string | null,"issuer_cnpj"?: string | null,"issuer_name"?: string,"kind": string,"manifest_code"?: number | null,"manifest_message"?: string | null,"manifest_protocol"?: string | null,"manifest_registered_at"?: string | null,"manifest_requested_at"?: string | null,"manifest_requested_by"?: string | null,"manifest_status"?: string,"nsu": string,"org_id": string,"protocol"?: string | null,"sefaz_situation"?: string,"total_cents"?: number,"unit_id": string,"updated_at"?: string,"xml_gzip": string
                  }
                  Update: {
                    "access_key"?: string,"created_at"?: string,"id"?: string,"issued_at"?: string | null,"issuer_cnpj"?: string | null,"issuer_name"?: string,"kind"?: string,"manifest_code"?: number | null,"manifest_message"?: string | null,"manifest_protocol"?: string | null,"manifest_registered_at"?: string | null,"manifest_requested_at"?: string | null,"manifest_requested_by"?: string | null,"manifest_status"?: string,"nsu"?: string,"org_id"?: string,"protocol"?: string | null,"sefaz_situation"?: string,"total_cents"?: number,"unit_id"?: string,"updated_at"?: string,"xml_gzip"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inbound_fiscal_documents_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"inbound_fiscal_events": {
                  Row: {
                    "access_key": string,"created_at": string,"description": string | null,"event_type": string,"nsu": string,"org_id": string,"protocol": string | null,"registered_at": string | null,"sequence": number,"unit_id": string,"updated_at": string,"xml_gzip": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_key": string,"created_at"?: string,"description"?: string | null,"event_type": string,"nsu": string,"org_id": string,"protocol"?: string | null,"registered_at"?: string | null,"sequence": number,"unit_id": string,"updated_at"?: string,"xml_gzip": string
                  }
                  Update: {
                    "access_key"?: string,"created_at"?: string,"description"?: string | null,"event_type"?: string,"nsu"?: string,"org_id"?: string,"protocol"?: string | null,"registered_at"?: string | null,"sequence"?: number,"unit_id"?: string,"updated_at"?: string,"xml_gzip"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inbound_fiscal_events_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"invites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by_uid": string | null,"access_kind": string,"created_at": string,"expires_at": string,"id": string,"invited_by": string,"invitee_name": string | null,"mobile": string | null,"org_id": string,"role_id": string | null,"status": string,"token_hash": string,"unit_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by_uid"?: string | null,"access_kind": string,"created_at": string,"expires_at": string,"id": string,"invited_by": string,"invitee_name"?: string | null,"mobile"?: string | null,"org_id": string,"role_id"?: string | null,"status": string,"token_hash": string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by_uid"?: string | null,"access_kind"?: string,"created_at"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string,"invitee_name"?: string | null,"mobile"?: string | null,"org_id"?: string,"role_id"?: string | null,"status"?: string,"token_hash"?: string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "invites_role_id_fk"
      columns: ["org_id","role_id"]
isOneToOne: false
      referencedRelation: "org_roles"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "invites_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"lead_qr_scans": {
                  Row: {
                    "campaign": string,"device": string,"document_id": string | null,"id": number,"medium": string,"org_id": string | null,"scanned_at": string,"source": string,"store": string,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign"?: string,"device": string,"document_id"?: string | null,"id"?: never,"medium"?: string,"org_id"?: string | null,"scanned_at"?: string,"source"?: string,"store": string,"unit_id"?: string | null
                  }
                  Update: {
                    "campaign"?: string,"device"?: string,"document_id"?: string | null,"id"?: never,"medium"?: string,"org_id"?: string | null,"scanned_at"?: string,"source"?: string,"store"?: string,"unit_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"member_funnel_events": {
                  Row: {
                    "access_kind": string | null,"actor_id": string | null,"event": string,"id": number,"member_uid": string | null,"org_id": string,"ts": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_kind"?: string | null,"actor_id"?: string | null,"event": string,"id"?: never,"member_uid"?: string | null,"org_id": string,"ts": string
                  }
                  Update: {
                    "access_kind"?: string | null,"actor_id"?: string | null,"event"?: string,"id"?: never,"member_uid"?: string | null,"org_id"?: string,"ts"?: string
                  }
                  Relationships: [
                    
                  ]
                },"member_operation_services": {
                  Row: {
                    "member_operation_id": string,"org_id": string,"service_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "member_operation_id": string,"org_id": string,"service_id": string
                  }
                  Update: {
                    "member_operation_id"?: string,"org_id"?: string,"service_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_operation_services_member_operation_id_fk"
      columns: ["org_id","member_operation_id"]
isOneToOne: false
      referencedRelation: "member_operations"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "member_operation_services_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "member_operation_services_service_id_fk"
      columns: ["org_id","service_id"]
isOneToOne: false
      referencedRelation: "catalog_items"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"member_operation_units": {
                  Row: {
                    "member_operation_id": string,"org_id": string,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "member_operation_id": string,"org_id": string,"unit_id": string
                  }
                  Update: {
                    "member_operation_id"?: string,"org_id"?: string,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_operation_units_member_operation_id_fk"
      columns: ["org_id","member_operation_id"]
isOneToOne: false
      referencedRelation: "member_operations"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "member_operation_units_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "member_operation_units_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"member_operations": {
                  Row: {
                    "catalog_service_ids": NonNullable<Json>,"created_at": string,"default_commission": Json | null,"id": string,"member_id": string,"org_id": string,"tax_identity": Json | null,"unit_ids": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "catalog_service_ids": NonNullable<Json>,"created_at": string,"default_commission"?: Json | null,"id": string,"member_id": string,"org_id": string,"tax_identity"?: Json | null,"unit_ids": NonNullable<Json>,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "catalog_service_ids"?: NonNullable<Json>,"created_at"?: string,"default_commission"?: Json | null,"id"?: string,"member_id"?: string,"org_id"?: string,"tax_identity"?: Json | null,"unit_ids"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_operations_member_id_fk"
      columns: ["org_id","member_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "member_operations_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "member_operations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    }
                  ]
                },"member_service_commissions": {
                  Row: {
                    "commission": NonNullable<Json>,"member_operation_id": string,"org_id": string,"service_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "commission": NonNullable<Json>,"member_operation_id": string,"org_id": string,"service_id": string,"updated_at"?: string
                  }
                  Update: {
                    "commission"?: NonNullable<Json>,"member_operation_id"?: string,"org_id"?: string,"service_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_service_commissions_member_operation_fk"
      columns: ["org_id","member_operation_id"]
isOneToOne: false
      referencedRelation: "member_operations"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "member_service_commissions_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "member_service_commissions_service_fk"
      columns: ["org_id","service_id"]
isOneToOne: false
      referencedRelation: "catalog_items"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "access_kind": string,"access_unit_ids": Json | null,"id": string,"invited_by": string | null,"joined_at": string,"org_id": string,"permissions": NonNullable<Json>,"role_id": string | null,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_kind": string,"access_unit_ids"?: Json | null,"id": string,"invited_by"?: string | null,"joined_at": string,"org_id": string,"permissions": NonNullable<Json>,"role_id"?: string | null,"status": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "access_kind"?: string,"access_unit_ids"?: Json | null,"id"?: string,"invited_by"?: string | null,"joined_at"?: string,"org_id"?: string,"permissions"?: NonNullable<Json>,"role_id"?: string | null,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "memberships_role_id_fk"
      columns: ["org_id","role_id"]
isOneToOne: false
      referencedRelation: "org_roles"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    }
                  ]
                },"message_templates": {
                  Row: {
                    "body": string | null,"enabled": boolean,"last_actor_uid": string | null,"org_id": string,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"enabled": boolean,"last_actor_uid"?: string | null,"org_id": string,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string | null,"enabled"?: boolean,"last_actor_uid"?: string | null,"org_id"?: string,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_templates_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"nfe_documents": {
                  Row: {
                    "access_key": string | null,"authorized_at": string | null,"cancel_protocol": string | null,"cancel_reason": string | null,"cancel_xml": string | null,"cancelled_at": string | null,"created_at": string,"created_by": string | null,"customer_id": string | null,"danfe_html": string | null,"emission_type": number | null,"environment": string,"id": string,"number": number,"number_burned_at": string | null,"order_id": string,"org_id": string,"protocol": string | null,"purpose": string,"recipient": NonNullable<Json>,"returned_items": Json | null,"returns_id": string | null,"series": number,"status": string,"status_code": number | null,"status_message": string | null,"taxation": Json | null,"total_cents": number | null,"unit_id": string,"updated_at": string,"xml": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_key"?: string | null,"authorized_at"?: string | null,"cancel_protocol"?: string | null,"cancel_reason"?: string | null,"cancel_xml"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"danfe_html"?: string | null,"emission_type"?: number | null,"environment": string,"id"?: string,"number": number,"number_burned_at"?: string | null,"order_id": string,"org_id": string,"protocol"?: string | null,"purpose"?: string,"recipient": NonNullable<Json>,"returned_items"?: Json | null,"returns_id"?: string | null,"series": number,"status"?: string,"status_code"?: number | null,"status_message"?: string | null,"taxation"?: Json | null,"total_cents"?: number | null,"unit_id": string,"updated_at"?: string,"xml"?: string | null
                  }
                  Update: {
                    "access_key"?: string | null,"authorized_at"?: string | null,"cancel_protocol"?: string | null,"cancel_reason"?: string | null,"cancel_xml"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"danfe_html"?: string | null,"emission_type"?: number | null,"environment"?: string,"id"?: string,"number"?: number,"number_burned_at"?: string | null,"order_id"?: string,"org_id"?: string,"protocol"?: string | null,"purpose"?: string,"recipient"?: NonNullable<Json>,"returned_items"?: Json | null,"returns_id"?: string | null,"series"?: number,"status"?: string,"status_code"?: number | null,"status_message"?: string | null,"taxation"?: Json | null,"total_cents"?: number | null,"unit_id"?: string,"updated_at"?: string,"xml"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "nfe_documents_customer_fk"
      columns: ["org_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "nfe_documents_order_fk"
      columns: ["org_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "nfe_documents_returns_fk"
      columns: ["org_id","returns_id"]
isOneToOne: false
      referencedRelation: "nfe_documents"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "nfe_documents_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"nfe_events": {
                  Row: {
                    "correction": string,"created_at": string,"created_by": string | null,"document_id": string,"id": string,"org_id": string,"protocol": string,"sequence": number,"unit_id": string,"xml": string
                  }
                  ComputedFields: never
                  Insert: {
                    "correction": string,"created_at"?: string,"created_by"?: string | null,"document_id": string,"id"?: string,"org_id": string,"protocol": string,"sequence": number,"unit_id": string,"xml": string
                  }
                  Update: {
                    "correction"?: string,"created_at"?: string,"created_by"?: string | null,"document_id"?: string,"id"?: string,"org_id"?: string,"protocol"?: string,"sequence"?: number,"unit_id"?: string,"xml"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "nfe_events_document_fk"
      columns: ["org_id","document_id"]
isOneToOne: false
      referencedRelation: "nfe_documents"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"nfse_documents": {
                  Row: {
                    "access_key": string | null,"amount_cents": number | null,"cancel_reason": string | null,"cancel_xml": string | null,"cancelled_at": string | null,"created_at": string,"created_by": string | null,"customer_name": string | null,"customer_tax_id": string | null,"danfse_url": string | null,"dps_id": string | null,"environment": string,"id": string,"issued_at": string | null,"number": number,"order_id": string,"org_id": string,"replaces_id": string | null,"series": number,"status": string,"status_message": string | null,"unit_id": string,"updated_at": string,"xml": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_key"?: string | null,"amount_cents"?: number | null,"cancel_reason"?: string | null,"cancel_xml"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_name"?: string | null,"customer_tax_id"?: string | null,"danfse_url"?: string | null,"dps_id"?: string | null,"environment": string,"id"?: string,"issued_at"?: string | null,"number": number,"order_id": string,"org_id": string,"replaces_id"?: string | null,"series": number,"status"?: string,"status_message"?: string | null,"unit_id": string,"updated_at"?: string,"xml"?: string | null
                  }
                  Update: {
                    "access_key"?: string | null,"amount_cents"?: number | null,"cancel_reason"?: string | null,"cancel_xml"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_name"?: string | null,"customer_tax_id"?: string | null,"danfse_url"?: string | null,"dps_id"?: string | null,"environment"?: string,"id"?: string,"issued_at"?: string | null,"number"?: number,"order_id"?: string,"org_id"?: string,"replaces_id"?: string | null,"series"?: number,"status"?: string,"status_message"?: string | null,"unit_id"?: string,"updated_at"?: string,"xml"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "nfse_documents_order_fk"
      columns: ["org_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "nfse_documents_replaces_fk"
      columns: ["org_id","replaces_id"]
isOneToOne: false
      referencedRelation: "nfse_documents"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "nfse_documents_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"nfse_iss_rate_cache": {
                  Row: {
                    "checked_at": string,"city_ibge_code": string,"national_code": string,"result": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"city_ibge_code": string,"national_code": string,"result": NonNullable<Json>
                  }
                  Update: {
                    "checked_at"?: string,"city_ibge_code"?: string,"national_code"?: string,"result"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "appointment_id": string | null,"created_at": string | null,"customer_id": string | null,"dispatch": Json | null,"dispatched_at": string | null,"event_key": string,"id": string,"org_id": string,"payload": NonNullable<Json>,"read_at": string | null,"snoozed_until": string | null,"source": string,"subscription_id": string | null,"type": string,"unit_id": string,"updated_at": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"created_at"?: string | null,"customer_id"?: string | null,"dispatch"?: Json | null,"dispatched_at"?: string | null,"event_key": string,"id": string,"org_id": string,"payload": NonNullable<Json>,"read_at"?: string | null,"snoozed_until"?: string | null,"source": string,"subscription_id"?: string | null,"type": string,"unit_id": string,"updated_at"?: string | null,"valid_until"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string | null,"created_at"?: string | null,"customer_id"?: string | null,"dispatch"?: Json | null,"dispatched_at"?: string | null,"event_key"?: string,"id"?: string,"org_id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"snoozed_until"?: string | null,"source"?: string,"subscription_id"?: string | null,"type"?: string,"unit_id"?: string,"updated_at"?: string | null,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "appointment_id": string | null,"cash_received_cents": number | null,"client_ref": string | null,"closed_at": string | null,"covered_subscription_id": string | null,"created_at": string,"customer_id": string | null,"discount_cents": number,"discount_percent": number | null,"id": string,"invoice_note": string | null,"items": NonNullable<Json>,"number": number,"offline_sold_at": string | null,"org_id": string,"payment_method": string | null,"payments": Json | null,"sent_at": string | null,"share_token": string | null,"status": string,"subtotal_cents": number,"total_cents": number,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"cash_received_cents"?: number | null,"client_ref"?: string | null,"closed_at"?: string | null,"covered_subscription_id"?: string | null,"created_at": string,"customer_id"?: string | null,"discount_cents": number,"discount_percent"?: number | null,"id": string,"invoice_note"?: string | null,"items": NonNullable<Json>,"number"?: number,"offline_sold_at"?: string | null,"org_id": string,"payment_method"?: string | null,"payments"?: Json | null,"sent_at"?: string | null,"share_token"?: string | null,"status": string,"subtotal_cents": number,"total_cents": number,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"cash_received_cents"?: number | null,"client_ref"?: string | null,"closed_at"?: string | null,"covered_subscription_id"?: string | null,"created_at"?: string,"customer_id"?: string | null,"discount_cents"?: number,"discount_percent"?: number | null,"id"?: string,"invoice_note"?: string | null,"items"?: NonNullable<Json>,"number"?: number,"offline_sold_at"?: string | null,"org_id"?: string,"payment_method"?: string | null,"payments"?: Json | null,"sent_at"?: string | null,"share_token"?: string | null,"status"?: string,"subtotal_cents"?: number,"total_cents"?: number,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_appointment_id_fk"
      columns: ["org_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "orders_customer_id_fk"
      columns: ["org_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "orders_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "orders_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"org_billing": {
                  Row: {
                    "billing_cycle": string | null,"cancel_at_period_end": boolean,"created_at": string,"current_period_end": string | null,"id": string,"org_id": string,"payment_due_since": string | null,"status": string,"stripe_customer_id": string | null,"stripe_subscription_id": string | null,"tier": string,"unit_quantity": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_cycle"?: string | null,"cancel_at_period_end"?: boolean,"created_at": string,"current_period_end"?: string | null,"id": string,"org_id": string,"payment_due_since"?: string | null,"status": string,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"tier": string,"unit_quantity"?: number,"updated_at"?: string
                  }
                  Update: {
                    "billing_cycle"?: string | null,"cancel_at_period_end"?: boolean,"created_at"?: string,"current_period_end"?: string | null,"id"?: string,"org_id"?: string,"payment_due_since"?: string | null,"status"?: string,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"tier"?: string,"unit_quantity"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_billing_org_id_fk"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"org_difal_rates": {
                  Row: {
                    "fcp_rate": number,"internal_rate": number,"org_id": string,"state": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fcp_rate"?: number,"internal_rate": number,"org_id": string,"state": string,"updated_at"?: string
                  }
                  Update: {
                    "fcp_rate"?: number,"internal_rate"?: number,"org_id"?: string,"state"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_difal_rates_org_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "org_difal_rates_state_fk"
      columns: ["state"]
isOneToOne: false
      referencedRelation: "difal_state_rates"
      referencedColumns: ["state"]
    }
                  ]
                },"org_features": {
                  Row: {
                    "created_at": string,"enabled_at": string,"feature": string,"org_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled_at"?: string,"feature": string,"org_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"enabled_at"?: string,"feature"?: string,"org_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_features_org_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"org_links": {
                  Row: {
                    "linked_at": string,"org_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "linked_at": string,"org_id": string,"user_id": string
                  }
                  Update: {
                    "linked_at"?: string,"org_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_links_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "org_links_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    }
                  ]
                },"org_roles": {
                  Row: {
                    "base_key": string | null,"created_at": string,"description": string | null,"id": string,"name": string,"org_id": string,"permissions": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_key"?: string | null,"created_at"?: string,"description"?: string | null,"id": string,"name": string,"org_id": string,"permissions": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "base_key"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"name"?: string,"org_id"?: string,"permissions"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_roles_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"orgs": {
                  Row: {
                    "branding": NonNullable<Json>,"created_at": string,"erased_at": string | null,"id": string,"name": string,"org_id": string,"owner_user_id": string,"slug": string,"updated_at": string,"vertical": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branding": NonNullable<Json>,"created_at": string,"erased_at"?: string | null,"id": string,"name": string,"org_id": string,"owner_user_id": string,"slug": string,"updated_at"?: string,"vertical": string,"website"?: string | null
                  }
                  Update: {
                    "branding"?: NonNullable<Json>,"created_at"?: string,"erased_at"?: string | null,"id"?: string,"name"?: string,"org_id"?: string,"owner_user_id"?: string,"slug"?: string,"updated_at"?: string,"vertical"?: string,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "orgs_owner_user_id_fkey"
      columns: ["owner_user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    }
                  ]
                },"plan_included_categories": {
                  Row: {
                    "category_id": string,"org_id": string,"plan_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"org_id": string,"plan_id": string
                  }
                  Update: {
                    "category_id"?: string,"org_id"?: string,"plan_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_included_categories_category_id_fk"
      columns: ["org_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "plan_included_categories_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "plan_included_categories_plan_id_fk"
      columns: ["org_id","plan_id"]
isOneToOne: false
      referencedRelation: "subscription_plans"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"plan_included_items": {
                  Row: {
                    "item_id": string,"org_id": string,"plan_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "item_id": string,"org_id": string,"plan_id": string
                  }
                  Update: {
                    "item_id"?: string,"org_id"?: string,"plan_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_included_items_item_id_fk"
      columns: ["org_id","item_id"]
isOneToOne: false
      referencedRelation: "catalog_items"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "plan_included_items_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "plan_included_items_plan_id_fk"
      columns: ["org_id","plan_id"]
isOneToOne: false
      referencedRelation: "subscription_plans"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"product_enrichment_queue": {
                  Row: {
                    "attempts": number,"gtin14": string,"next_attempt_at": string,"requested_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"gtin14": string,"next_attempt_at"?: string,"requested_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"gtin14"?: string,"next_attempt_at"?: string,"requested_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"product_observations": {
                  Row: {
                    "brand": string | null,"category": string | null,"found": boolean,"gtin14": string,"name": string | null,"ncm": string | null,"observed_at": string,"photo_url": string | null,"source": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "brand"?: string | null,"category"?: string | null,"found": boolean,"gtin14": string,"name"?: string | null,"ncm"?: string | null,"observed_at"?: string,"photo_url"?: string | null,"source": string,"url"?: string | null
                  }
                  Update: {
                    "brand"?: string | null,"category"?: string | null,"found"?: boolean,"gtin14"?: string,"name"?: string | null,"ncm"?: string | null,"observed_at"?: string,"photo_url"?: string | null,"source"?: string,"url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"products": {
                  Row: {
                    "brand": string | null,"category": string | null,"cest": string | null,"created_at": string,"description": string | null,"gtin14": string,"measures": Json | null,"name": string,"name_leftovers": (string)[],"name_score": number,"ncm": string | null,"photo_url": string | null,"source": Database["public"]['Enums']["product_source"],"updated_at": string,"utrib": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "brand"?: string | null,"category"?: string | null,"cest"?: string | null,"created_at"?: string,"description"?: string | null,"gtin14": string,"measures"?: Json | null,"name": string,"name_leftovers"?: (string)[],"name_score"?: number,"ncm"?: string | null,"photo_url"?: string | null,"source": Database["public"]['Enums']["product_source"],"updated_at"?: string,"utrib"?: string | null
                  }
                  Update: {
                    "brand"?: string | null,"category"?: string | null,"cest"?: string | null,"created_at"?: string,"description"?: string | null,"gtin14"?: string,"measures"?: Json | null,"name"?: string,"name_leftovers"?: (string)[],"name_score"?: number,"ncm"?: string | null,"photo_url"?: string | null,"source"?: Database["public"]['Enums']["product_source"],"updated_at"?: string,"utrib"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"registry_lookup_requests": {
                  Row: {
                    "org_id": string,"requested_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "org_id": string,"requested_at"?: string
                  }
                  Update: {
                    "org_id"?: string,"requested_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "registry_lookup_requests_org_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"self_booking_blocked": {
                  Row: {
                    "blocked_at": string,"id": number,"org_id": string,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_at"?: string,"id"?: never,"org_id": string,"unit_id": string
                  }
                  Update: {
                    "blocked_at"?: string,"id"?: never,"org_id"?: string,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "self_booking_blocked_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"stripe_webhook_events": {
                  Row: {
                    "done_at": string | null,"event_id": string,"processed_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "done_at"?: string | null,"event_id": string,"processed_at"?: string
                  }
                  Update: {
                    "done_at"?: string | null,"event_id"?: string,"processed_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"subscription_plans": {
                  Row: {
                    "active": boolean,"allowed_time_scope": Json | null,"archived_at": string | null,"billing_cycle": string,"booking_limits": Json | null,"created_at": string,"description": string | null,"id": string,"included_category_ids": NonNullable<Json>,"included_item_ids": NonNullable<Json>,"name": string,"org_id": string,"price_cents": number,"unit_id": string,"updated_at": string,"usage_limit": NonNullable<Json>,"usage_limit_kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active": boolean,"allowed_time_scope"?: Json | null,"archived_at"?: string | null,"billing_cycle": string,"booking_limits"?: Json | null,"created_at": string,"description"?: string | null,"id": string,"included_category_ids": NonNullable<Json>,"included_item_ids": NonNullable<Json>,"name": string,"org_id": string,"price_cents": number,"unit_id": string,"updated_at"?: string,"usage_limit": NonNullable<Json>,"usage_limit_kind": string
                  }
                  Update: {
                    "active"?: boolean,"allowed_time_scope"?: Json | null,"archived_at"?: string | null,"billing_cycle"?: string,"booking_limits"?: Json | null,"created_at"?: string,"description"?: string | null,"id"?: string,"included_category_ids"?: NonNullable<Json>,"included_item_ids"?: NonNullable<Json>,"name"?: string,"org_id"?: string,"price_cents"?: number,"unit_id"?: string,"updated_at"?: string,"usage_limit"?: NonNullable<Json>,"usage_limit_kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_plans_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "subscription_plans_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "billing_cycle": string,"cancel_at_period_end": boolean,"cancellation_reason": string | null,"cancelled_at": string | null,"created_at": string,"current_period": NonNullable<Json>,"customer_id": string,"customer_user_id": string | null,"id": string,"next_charge_date": string | null,"org_id": string,"past_due_cycles": number,"past_due_threshold": number,"plan": NonNullable<Json>,"status": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_cycle": string,"cancel_at_period_end": boolean,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"created_at": string,"current_period": NonNullable<Json>,"customer_id": string,"customer_user_id"?: string | null,"id": string,"next_charge_date"?: string | null,"org_id": string,"past_due_cycles": number,"past_due_threshold": number,"plan": NonNullable<Json>,"status": string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "billing_cycle"?: string,"cancel_at_period_end"?: boolean,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"current_period"?: NonNullable<Json>,"customer_id"?: string,"customer_user_id"?: string | null,"id"?: string,"next_charge_date"?: string | null,"org_id"?: string,"past_due_cycles"?: number,"past_due_threshold"?: number,"plan"?: NonNullable<Json>,"status"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_customer_id_fk"
      columns: ["org_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "subscriptions_customer_user_id_fkey"
      columns: ["customer_user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["uid"]
    },{
      foreignKeyName: "subscriptions_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    },{
      foreignKeyName: "subscriptions_unit_id_fk"
      columns: ["org_id","unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"unit_billing": {
                  Row: {
                    "billing_cycle": string | null,"cancel_at_period_end": boolean,"created_at": string,"current_period_end": string | null,"org_id": string,"payment_due_since": string | null,"status": string,"stripe_subscription_id": string | null,"tier": string,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_cycle"?: string | null,"cancel_at_period_end"?: boolean,"created_at"?: string,"current_period_end"?: string | null,"org_id": string,"payment_due_since"?: string | null,"status": string,"stripe_subscription_id"?: string | null,"tier"?: string,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "billing_cycle"?: string | null,"cancel_at_period_end"?: boolean,"created_at"?: string,"current_period_end"?: string | null,"org_id"?: string,"payment_due_since"?: string | null,"status"?: string,"stripe_subscription_id"?: string | null,"tier"?: string,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_billing_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: true
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"unit_billing_holds": {
                  Row: {
                    "created_at": string,"org_id": string,"reason": string | null,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"org_id": string,"reason"?: string | null,"unit_id": string
                  }
                  Update: {
                    "created_at"?: string,"org_id"?: string,"reason"?: string | null,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_billing_holds_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: true
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"unit_google_business": {
                  Row: {
                    "action_link_name": string | null,"available_locations": NonNullable<Json>,"connected_by_uid": string,"created_at": string,"description": string | null,"last_error": string | null,"location_name": string | null,"location_title": string | null,"org_id": string,"status": string,"sync_requested_at": string | null,"synced_at": string | null,"unit_id": string,"updated_at": string,"website_uri": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action_link_name"?: string | null,"available_locations"?: NonNullable<Json>,"connected_by_uid": string,"created_at"?: string,"description"?: string | null,"last_error"?: string | null,"location_name"?: string | null,"location_title"?: string | null,"org_id": string,"status": string,"sync_requested_at"?: string | null,"synced_at"?: string | null,"unit_id": string,"updated_at"?: string,"website_uri"?: string | null
                  }
                  Update: {
                    "action_link_name"?: string | null,"available_locations"?: NonNullable<Json>,"connected_by_uid"?: string,"created_at"?: string,"description"?: string | null,"last_error"?: string | null,"location_name"?: string | null,"location_title"?: string | null,"org_id"?: string,"status"?: string,"sync_requested_at"?: string | null,"synced_at"?: string | null,"unit_id"?: string,"updated_at"?: string,"website_uri"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_google_business_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: true
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"unit_nfce_settings": {
                  Row: {
                    "auto_issue": boolean,"buyer_id_threshold_cents": number,"certificate_cnpj": string | null,"certificate_not_after": string | null,"certificate_password_secret_id": string | null,"certificate_secret_id": string | null,"city_ibge_code": string | null,"created_at": string,"csc_id": string | null,"csc_secret_id": string | null,"enabled": boolean,"environment": string,"inbound_nfe_auto_ciencia": boolean,"inbound_nfe_enabled": boolean,"next_number": number,"offline_contingency": boolean,"org_id": string,"registry_check": Json | null,"scale_code_length": number,"scale_value": string,"series": number,"simples_ibs_cbs": boolean,"state_registration": string | null,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_issue"?: boolean,"buyer_id_threshold_cents"?: number,"certificate_cnpj"?: string | null,"certificate_not_after"?: string | null,"certificate_password_secret_id"?: string | null,"certificate_secret_id"?: string | null,"city_ibge_code"?: string | null,"created_at"?: string,"csc_id"?: string | null,"csc_secret_id"?: string | null,"enabled"?: boolean,"environment"?: string,"inbound_nfe_auto_ciencia"?: boolean,"inbound_nfe_enabled"?: boolean,"next_number"?: number,"offline_contingency"?: boolean,"org_id": string,"registry_check"?: Json | null,"scale_code_length"?: number,"scale_value"?: string,"series"?: number,"simples_ibs_cbs"?: boolean,"state_registration"?: string | null,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "auto_issue"?: boolean,"buyer_id_threshold_cents"?: number,"certificate_cnpj"?: string | null,"certificate_not_after"?: string | null,"certificate_password_secret_id"?: string | null,"certificate_secret_id"?: string | null,"city_ibge_code"?: string | null,"created_at"?: string,"csc_id"?: string | null,"csc_secret_id"?: string | null,"enabled"?: boolean,"environment"?: string,"inbound_nfe_auto_ciencia"?: boolean,"inbound_nfe_enabled"?: boolean,"next_number"?: number,"offline_contingency"?: boolean,"org_id"?: string,"registry_check"?: Json | null,"scale_code_length"?: number,"scale_value"?: string,"series"?: number,"simples_ibs_cbs"?: boolean,"state_registration"?: string | null,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_nfce_settings_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: true
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"unit_nfe_settings": {
                  Row: {
                    "contingency": string | null,"contingency_reason": string | null,"contingency_since": string | null,"created_at": string,"enabled": boolean,"environment": string,"next_number": number,"org_id": string,"series": number,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contingency"?: string | null,"contingency_reason"?: string | null,"contingency_since"?: string | null,"created_at"?: string,"enabled"?: boolean,"environment"?: string,"next_number"?: number,"org_id": string,"series"?: number,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "contingency"?: string | null,"contingency_reason"?: string | null,"contingency_since"?: string | null,"created_at"?: string,"enabled"?: boolean,"environment"?: string,"next_number"?: number,"org_id"?: string,"series"?: number,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_nfe_settings_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: true
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"unit_nfse_settings": {
                  Row: {
                    "city_ibge_code": string | null,"created_at": string,"default_ibs_cbs_classification": string,"default_ibs_cbs_cst": string,"default_national_code": string | null,"default_nbs": string | null,"enabled": boolean,"environment": string,"ibs_cbs": boolean,"iss_rate": number,"municipal_registration": string | null,"next_number": number,"operation_code": string,"org_id": string,"series": number,"simples_tax_rate": number | null,"special_regime": number,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city_ibge_code"?: string | null,"created_at"?: string,"default_ibs_cbs_classification"?: string,"default_ibs_cbs_cst"?: string,"default_national_code"?: string | null,"default_nbs"?: string | null,"enabled"?: boolean,"environment"?: string,"ibs_cbs"?: boolean,"iss_rate"?: number,"municipal_registration"?: string | null,"next_number"?: number,"operation_code"?: string,"org_id": string,"series"?: number,"simples_tax_rate"?: number | null,"special_regime"?: number,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "city_ibge_code"?: string | null,"created_at"?: string,"default_ibs_cbs_classification"?: string,"default_ibs_cbs_cst"?: string,"default_national_code"?: string | null,"default_nbs"?: string | null,"enabled"?: boolean,"environment"?: string,"ibs_cbs"?: boolean,"iss_rate"?: number,"municipal_registration"?: string | null,"next_number"?: number,"operation_code"?: string,"org_id"?: string,"series"?: number,"simples_tax_rate"?: number | null,"special_regime"?: number,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_nfse_settings_unit_fk"
      columns: ["org_id","unit_id"]
isOneToOne: true
      referencedRelation: "units"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"units": {
                  Row: {
                    "address": NonNullable<Json>,"agenda": NonNullable<Json>,"agenda_mode": string,"archived_at": string | null,"created_at": string,"email": string | null,"fiscal": NonNullable<Json>,"fiscal_kind": string,"google_review_url": string | null,"id": string,"mobile": string | null,"name": string,"normal_regime": string | null,"org_id": string,"public_visible": boolean | null,"slug": string,"tax_identity": Json | null,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address": NonNullable<Json>,"agenda": NonNullable<Json>,"agenda_mode": string,"archived_at"?: string | null,"created_at": string,"email"?: string | null,"fiscal": NonNullable<Json>,"fiscal_kind": string,"google_review_url"?: string | null,"id": string,"mobile"?: string | null,"name": string,"normal_regime"?: string | null,"org_id": string,"public_visible"?: boolean | null,"slug": string,"tax_identity"?: Json | null,"timezone": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: NonNullable<Json>,"agenda"?: NonNullable<Json>,"agenda_mode"?: string,"archived_at"?: string | null,"created_at"?: string,"email"?: string | null,"fiscal"?: NonNullable<Json>,"fiscal_kind"?: string,"google_review_url"?: string | null,"id"?: string,"mobile"?: string | null,"name"?: string,"normal_regime"?: string | null,"org_id"?: string,"public_visible"?: boolean | null,"slug"?: string,"tax_identity"?: Json | null,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "units_org_id_fk"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                },"users": {
                  Row: {
                    "address": Json | null,"anonymized_at": string | null,"avatar_url": string | null,"bio": string | null,"birth_date": string | null,"claimed_at": string | null,"completion_completed": boolean,"created_at": string,"current_org_id": string | null,"display_name": string | null,"email": string | null,"email_verified": boolean,"last_unit_ids": NonNullable<Json>,"mobile": string | null,"privacy_accepted_at": string | null,"privacy_version": string | null,"specialties": Json | null,"tax_identity": Json | null,"terms_accepted_at": string | null,"terms_version": string | null,"uid": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: Json | null,"anonymized_at"?: string | null,"avatar_url"?: string | null,"bio"?: string | null,"birth_date"?: string | null,"claimed_at"?: string | null,"completion_completed": boolean,"created_at": string,"current_org_id"?: string | null,"display_name"?: string | null,"email"?: string | null,"email_verified": boolean,"last_unit_ids"?: NonNullable<Json>,"mobile"?: string | null,"privacy_accepted_at"?: string | null,"privacy_version"?: string | null,"specialties"?: Json | null,"tax_identity"?: Json | null,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"uid": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: Json | null,"anonymized_at"?: string | null,"avatar_url"?: string | null,"bio"?: string | null,"birth_date"?: string | null,"claimed_at"?: string | null,"completion_completed"?: boolean,"created_at"?: string,"current_org_id"?: string | null,"display_name"?: string | null,"email"?: string | null,"email_verified"?: boolean,"last_unit_ids"?: NonNullable<Json>,"mobile"?: string | null,"privacy_accepted_at"?: string | null,"privacy_version"?: string | null,"specialties"?: Json | null,"tax_identity"?: Json | null,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"uid"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "users_current_org_id_fkey"
      columns: ["current_org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["org_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invite":
{ Args: { "p_invite_id": string,"p_org_id": string,"p_token": string }; Returns: {
              "access_kind": string,"outcome": string
            }[]
                           },
"apply_catalog_import":
{ Args: { "p_branch_id": string,"p_choices": Json,"p_import_id": string,"p_org_id": string }; Returns: Json
                           },
"apply_customer_import":
{ Args: { "p_import_id": string,"p_org_id": string }; Returns: Json
                           },
"apply_subscription_transition":
{ Args: { "p_charge_expected_at"?: string,"p_charge_id"?: string,"p_charge_patch"?: Json,"p_new_charge"?: Json,"p_new_subscription"?: Json,"p_org_id": string,"p_subscription_expected_at"?: string,"p_subscription_id": string,"p_subscription_patch": Json }; Returns: undefined
                           },
"assign_member_role":
{ Args: { "p_membership_id": string,"p_org_id": string,"p_role_id": string }; Returns: string
                           },
"authorize_inbound_nfe":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: string
                           },
"cancel_closed_order":
{ Args: { "p_order_id": string,"p_org_id": string }; Returns: undefined
                           },
"cancel_own_appointment":
{ Args: { "p_appointment_id": string,"p_cancelled_by"?: string,"p_org_id": string }; Returns: boolean
                           },
"cancel_own_future_appointments":
{ Args: { "p_org_id": string }; Returns: number
                           },
"cancel_own_subscription":
{ Args: { "p_org_id": string,"p_subscription_id": string }; Returns: boolean
                           },
"choose_google_business_location":
{ Args: { "p_location_name": string,"p_unit_id": string }; Returns: undefined
                           },
"claim_customer_invite":
{ Args: { "p_customer_id": string,"p_org_id": string,"p_token": string }; Returns: {
              "customer_id": string,"outcome": string
            }[]
                           },
"claim_fiscal_gtin_query":
{ Args: { "p_gtin": string,"p_org_id": string }; Returns: string
                           },
"close_order":
{ Args: { "p_accrue_commissions": boolean,"p_cash_received_cents"?: number,"p_expected_total_cents"?: number,"p_invoice_note"?: string,"p_member_names"?: Json,"p_order_id": string,"p_org_id": string,"p_payment_method"?: string,"p_payments"?: Json,"p_subscription_id"?: string }; Returns: number
                           },
"create_org":
{ Args: { "p_name": string,"p_slug": string,"p_vertical": string }; Returns: string
                           },
"create_org_role":
{ Args: { "p_description": string,"p_name": string,"p_org_id": string,"p_permissions": Json }; Returns: string
                           },
"customer_ids_in_unit":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: string[]
                           },
"customer_quota_left":
{ Args: { "p_org_id": string }; Returns: number
                           },
"delete_org_role":
{ Args: { "p_org_id": string,"p_role_id": string }; Returns: undefined
                           },
"discard_data_import":
{ Args: { "p_import_id": string,"p_org_id": string }; Returns: undefined
                           },
"disconnect_google_business":
{ Args: { "p_unit_id": string }; Returns: undefined
                           },
"duplicate_org_role":
{ Args: { "p_org_id": string,"p_role_id": string }; Returns: string
                           },
"end_own_subscriptions":
{ Args: { "p_org_id": string }; Returns: {
              "cancelled_charges": number,"cancelled_subscriptions": number,"had_active": boolean
            }[]
                           },
"erase_customer_cascade":
{ Args: { "p_actor_uid"?: string,"p_org_id": string,"p_user_id": string }; Returns: {
              "cancelled_appointments": number,"cancelled_charges": number,"cancelled_subscriptions": number,"had_active": boolean
            }[]
                           },
"erase_owned_org":
{ Args: { "p_org_id": string }; Returns: Json
                           },
"extend_appointment":
{ Args: { "p_appointment_id": string,"p_minutes": number,"p_org_id": string }; Returns: string
                           },
"fiscal_environment":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fiscal_gtin_query_org":
{ Args: { "p_gtin14": string,"p_preferred_org_id"?: string }; Returns: string
                           },
"google_business_complete_connect":
{ Args: { "p_locations": Json,"p_refresh_token": string,"p_state": string }; Returns: Json
                           },
"google_business_sync_done":
{ Args: { "p_action_link_name": string,"p_error": string,"p_org_id": string,"p_requested_at": string,"p_unit_id": string }; Returns: undefined
                           },
"google_business_sync_take":
{ Args: { "p_limit": number }; Returns: Json
                           },
"import_job_attach":
{ Args: { "p_addresses": Json,"p_import_id": string,"p_org_id": string }; Returns: undefined
                           },
"import_job_context":
{ Args: { "p_import_id": string,"p_org_id": string }; Returns: Json
                           },
"import_job_dispatch_token":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"import_job_done":
{ Args: { "p_msg_id": number }; Returns: undefined
                           },
"import_job_fail":
{ Args: { "p_failure": string,"p_import_id": string,"p_org_id": string }; Returns: undefined
                           },
"import_job_retry":
{ Args: { "p_delay_seconds": number,"p_msg_id": number }; Returns: undefined
                           },
"import_job_save_plan":
{ Args: { "p_chunks": Json,"p_import_id": string,"p_org_id": string,"p_plan": Json,"p_summary": Json }; Returns: undefined
                           },
"import_job_take":
{ Args: { "p_visibility_seconds": number }; Returns: {
              "message": Json,"msg_id": number,"read_ct": number
            }[]
                           },
"inbound_auto_manifest_claim":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: (string)[]
                           },
"inbound_dfe_claim":
{ Args: { "p_cnpj": string,"p_org_id": string,"p_unit_id": string }; Returns: Json
                           },
"inbound_dfe_progress":
{ Args: { "p_cstat": number,"p_done": boolean,"p_error": string,"p_max_nsu": string,"p_message": string,"p_org_id": string,"p_ult_nsu": string,"p_unit_id": string,"p_wait": boolean }; Returns: undefined
                           },
"inbound_dfe_store":
{ Args: { "p_documents": Json,"p_org_id": string,"p_unit_id": string }; Returns: number
                           },
"inbound_manifest_finish":
{ Args: { "p_org_id": string,"p_results": Json }; Returns: undefined
                           },
"inbound_manifested_keys":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: (string)[]
                           },
"inbound_pending_full_keys":
{ Args: { "p_limit": number,"p_org_id": string,"p_unit_id": string }; Returns: (string)[]
                           },
"invite_preview":
{ Args: { "p_invite_id": string,"p_org_id": string,"p_token": string }; Returns: {
              "access_kind": string,"org_name": string,"outcome": string
            }[]
                           },
"issue_customer_invite":
{ Args: { "p_birth_date"?: string,"p_mobile": string,"p_name"?: string,"p_org_id": string,"p_token_hash": string,"p_unit_id": string }; Returns: {
              "customer_id": string,"has_account": boolean
            }[]
                           },
"join_org_as_customer":
{ Args: { "p_acquisition"?: Json,"p_org_id": string }; Returns: {
              "created": boolean,"customer_id": string
            }[]
                           },
"link_order_customer":
{ Args: { "p_customer_id": string,"p_expected_customer_id": string,"p_order_id": string,"p_org_id": string }; Returns: undefined
                           },
"my_appointments":
{ Args: Record<PropertyKey, never>; Returns: {
              "appointment_id": string,"order_discount_cents": number,"order_items": Json,"org_id": string,"org_slug": string,"professional_name": string,"service_active": boolean,"service_category_id": string,"service_name": string,"unit_agenda": Json,"unit_id": string,"unit_name": string,"unit_slug": string,"unit_timezone": string
            }[]
                           },
"nfce_abort_cancel":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: undefined
                           },
"nfce_begin_cancel":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: Json
                           },
"nfce_begin_retransmit":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: Json
                           },
"nfce_begin_void":
{ Args: { "p_first_number": number,"p_last_number": number,"p_org_id": string,"p_series": number,"p_unit_id": string }; Returns: Json
                           },
"nfce_burn_number":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: undefined
                           },
"nfce_can_configure":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: boolean
                           },
"nfce_enter_contingency":
{ Args: { "p_access_key": string,"p_danfe_html": string,"p_document_id": string,"p_org_id": string,"p_since": string,"p_total_cents": number,"p_xml": string }; Returns: undefined
                           },
"nfce_finish":
{ Args: { "p_authorized_at": string,"p_code": number,"p_danfe_html": string,"p_document_id": string,"p_message": string,"p_org_id": string,"p_protocol": string,"p_status": string,"p_xml": string }; Returns: undefined
                           },
"nfce_finish_cancel":
{ Args: { "p_document_id": string,"p_org_id": string,"p_protocol": string,"p_reason": string,"p_xml": string }; Returns: undefined
                           },
"nfce_finish_void":
{ Args: { "p_created_by": string,"p_environment": string,"p_first_number": number,"p_last_number": number,"p_org_id": string,"p_protocol": string,"p_reason": string,"p_series": number,"p_unit_id": string,"p_xml": string }; Returns: undefined
                           },
"nfce_record_attempt":
{ Args: { "p_access_key": string,"p_document_id": string,"p_org_id": string,"p_total_cents": number,"p_xml": string }; Returns: undefined
                           },
"nfce_record_registry":
{ Args: { "p_check": Json,"p_org_id": string,"p_unit_id": string }; Returns: undefined
                           },
"nfce_reserve":
{ Args: { "p_buyer_tax_id": string,"p_order_id": string,"p_org_id": string }; Returns: Json
                           },
"nfce_restore_original":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: undefined
                           },
"nfce_retry_take":
{ Args: { "p_limit": number }; Returns: Json[]
                           },
"nfce_schedule_recovery":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: undefined
                           },
"nfce_secrets":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: Json
                           },
"nfce_store_certificate":
{ Args: { "p_cnpj": string,"p_not_after": string,"p_org_id": string,"p_password": string,"p_pfx_base64": string,"p_unit_id": string }; Returns: undefined
                           },
"nfe_begin_event":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: Json
                           },
"nfe_begin_void":
{ Args: { "p_first_number": number,"p_last_number": number,"p_org_id": string,"p_series": number,"p_unit_id": string }; Returns: Json
                           },
"nfe_burn_number":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: undefined
                           },
"nfe_finish":
{ Args: { "p_authorized_at": string,"p_code": number,"p_danfe_html": string,"p_document_id": string,"p_message": string,"p_org_id": string,"p_protocol": string,"p_status": string,"p_xml": string }; Returns: undefined
                           },
"nfe_finish_cancel":
{ Args: { "p_document_id": string,"p_org_id": string,"p_protocol": string,"p_reason": string,"p_xml": string }; Returns: undefined
                           },
"nfe_finish_correction":
{ Args: { "p_correction": string,"p_created_by": string,"p_document_id": string,"p_org_id": string,"p_protocol": string,"p_sequence": number,"p_xml": string }; Returns: undefined
                           },
"nfe_finish_void":
{ Args: { "p_created_by": string,"p_environment": string,"p_first_number": number,"p_last_number": number,"p_org_id": string,"p_protocol": string,"p_reason": string,"p_series": number,"p_unit_id": string,"p_xml": string }; Returns: undefined
                           },
"nfe_record_attempt":
{ Args: { "p_access_key": string,"p_document_id": string,"p_emission_type": number,"p_org_id": string,"p_total_cents": number,"p_xml": string }; Returns: undefined
                           },
"nfe_reserve":
{ Args: { "p_customer_id"?: string,"p_order_id": string,"p_org_id": string,"p_return_items"?: Json,"p_returns_document_id": string }; Returns: Json
                           },
"nfse_begin_cancel":
{ Args: { "p_document_id": string,"p_org_id": string }; Returns: Json
                           },
"nfse_finish":
{ Args: { "p_access_key": string,"p_danfse_url": string,"p_document_id": string,"p_message": string,"p_org_id": string,"p_status": string,"p_xml": string }; Returns: undefined
                           },
"nfse_finish_cancel":
{ Args: { "p_document_id": string,"p_org_id": string,"p_reason": string,"p_xml": string }; Returns: undefined
                           },
"nfse_iss_lookup_begin":
{ Args: { "p_city_ibge_code": string,"p_national_code": string,"p_org_id": string,"p_unit_id": string }; Returns: Json
                           },
"nfse_iss_lookup_store":
{ Args: { "p_city_ibge_code": string,"p_national_code": string,"p_result": Json }; Returns: undefined
                           },
"nfse_record_attempt":
{ Args: { "p_amount_cents": number,"p_document_id": string,"p_dps_id": string,"p_org_id": string,"p_xml": string }; Returns: undefined
                           },
"nfse_reserve":
{ Args: { "p_customer_name"?: string,"p_customer_tax_id": string,"p_order_id": string,"p_org_id": string,"p_replaces_document_id": string }; Returns: Json
                           },
"public_order_quote":
{ Args: { "p_token": string }; Returns: Json
                           },
"public_unit_blocks":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: {
              "close": string,"end_at": string,"id": string,"kind": string,"member_operation_id": string,"open": string,"start_at": string,"weekday": string
            }[]
                           },
"public_unit_busy":
{ Args: { "p_from": string,"p_org_id": string,"p_to": string,"p_unit_id": string }; Returns: {
              "end_at": string,"member_operation_id": string,"start_at": string
            }[]
                           },
"public_unit_contact":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: string
                           },
"public_unit_professionals":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: {
              "id": string,"name": string,"service_ids": (string)[]
            }[]
                           },
"public_unit_services":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: {
              "category_id": string,"category_name": string,"duration_minutes": number,"id": string,"name": string,"price_cents": number,"required_resources": (string)[],"starting_price": boolean
            }[]
                           },
"record_fiscal_sync_failure":
{ Args: { "p_dataset_key": string,"p_error": string }; Returns: undefined
                           },
"record_lead_qr_scan":
{ Args: { "p_campaign": string,"p_device": string,"p_document_id": string,"p_medium": string,"p_source": string,"p_store": string }; Returns: string
                           },
"record_self_booking_blocked":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: undefined
                           },
"register_customer":
{ Args: { "p_acquisition"?: Json,"p_birth_date"?: string,"p_email"?: string,"p_mobile": string,"p_name": string,"p_org_id": string }; Returns: {
              "customer_id": string,"user_id": string
            }[]
                           },
"register_fiscal_customer":
{ Args: { "p_address": Json,"p_email": string,"p_ie_indicator"?: number,"p_legal_name"?: string,"p_name": string,"p_org_id": string,"p_state_registration"?: string,"p_tax_id": string,"p_unit_id": string }; Returns: string
                           },
"registry_lookup_begin":
{ Args: { "p_cnpj": string,"p_org_id": string,"p_state": string }; Returns: Json
                           },
"registry_lookup_store":
{ Args: { "p_cnpj": string,"p_result": Json,"p_state": string }; Returns: undefined
                           },
"request_product_enrichment":
{ Args: { "p_gtin14": string,"p_org_id": string }; Returns: boolean
                           },
"reschedule_own_appointment":
{ Args: { "p_appointment_id": string,"p_org_id": string,"p_start_at": string }; Returns: boolean
                           },
"reset_org_difal_rate":
{ Args: { "p_org_id": string,"p_state": string }; Returns: undefined
                           },
"restore_org_role":
{ Args: { "p_org_id": string,"p_role_id": string }; Returns: undefined
                           },
"sale_customer":
{ Args: { "p_customer_id": string,"p_org_id": string,"p_tax_id": string,"p_unit_id": string }; Returns: Json
                           },
"save_customer_tax_id":
{ Args: { "p_customer_id": string,"p_org_id": string,"p_tax_id": string }; Returns: undefined
                           },
"save_org_difal_rate":
{ Args: { "p_fcp_rate": number,"p_internal_rate": number,"p_org_id": string,"p_state": string }; Returns: undefined
                           },
"save_unit_nfce_retail":
{ Args: { "p_auto_issue": boolean,"p_buyer_id_threshold_cents": number,"p_offline_contingency": boolean,"p_org_id": string,"p_scale_code_length": number,"p_scale_value": string,"p_unit_id": string }; Returns: undefined
                           },
"save_unit_nfce_settings":
{ Args: { "p_city_ibge_code": string,"p_csc_id": string,"p_csc_secret": string,"p_enabled": boolean,"p_next_number": number,"p_org_id": string,"p_series": number,"p_simples_ibs_cbs": boolean,"p_state_registration": string,"p_unit_id": string }; Returns: undefined
                           },
"save_unit_nfe_settings":
{ Args: { "p_enabled": boolean,"p_next_number": number,"p_org_id": string,"p_series": number,"p_unit_id": string }; Returns: undefined
                           },
"save_unit_nfse_settings":
{ Args: { "p_city_ibge_code": string,"p_default_ibs_cbs_classification": string,"p_default_ibs_cbs_cst": string,"p_default_national_code": string,"p_default_nbs": string,"p_enabled": boolean,"p_ibs_cbs": boolean,"p_iss_rate": number,"p_municipal_registration": string,"p_next_number": number,"p_operation_code": string,"p_org_id": string,"p_series": number,"p_simples_tax_rate"?: number,"p_special_regime": number,"p_unit_id": string }; Returns: undefined
                           },
"search_products":
{ Args: { "p_limit": number,"p_query": string }; Returns: {
              "brand": string | null,
"category": string | null,
"cest": string | null,
"created_at": string,
"description": string | null,
"gtin14": string,
"measures": Json | null,
"name": string,
"name_leftovers": (string)[],
"name_score": number,
"ncm": string | null,
"photo_url": string | null,
"source": Database["public"]['Enums']["product_source"],
"updated_at": string,
"utrib": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "products"
        isOneToOne: false
        isSetofReturn: true
      } },
"self_book_appointment":
{ Args: { "p_appointment_id": string,"p_attribution"?: Json,"p_member_operation_id": string,"p_org_id": string,"p_service_id": string,"p_start_at": string,"p_unit_id": string }; Returns: {
              "customer_created": boolean,"customer_id": string
            }[]
                           },
"self_booking_status":
{ Args: { "p_org_id": string,"p_unit_id": string }; Returns: {
              "quota": number,"quota_reached": boolean,"used": number
            }[]
                           },
"set_inbound_nfe_enabled":
{ Args: { "p_enabled": boolean,"p_org_id": string,"p_unit_id": string }; Returns: undefined
                           },
"set_member_service_commissions":
{ Args: { "p_commissions": Json,"p_member_operation_id": string,"p_org_id": string }; Returns: undefined
                           },
"set_member_units":
{ Args: { "p_membership_id": string,"p_org_id": string,"p_unit_ids": Json }; Returns: undefined
                           },
"set_nfe_contingency":
{ Args: { "p_org_id": string,"p_reason": string,"p_type": string,"p_unit_id": string }; Returns: undefined
                           },
"set_unit_normal_regime":
{ Args: { "p_normal_regime": string,"p_org_id": string,"p_unit_id": string }; Returns: undefined
                           },
"start_catalog_import":
{ Args: { "p_org_id": string,"p_session": string,"p_unit_id": string }; Returns: string
                           },
"start_customer_import":
{ Args: { "p_home_unit_id"?: string,"p_org_id": string,"p_session": string }; Returns: string
                           },
"start_google_business_connect":
{ Args: { "p_unit_id": string }; Returns: string
                           },
"supersede_fixed_cost":
{ Args: { "p_amount_cents": number,"p_effective_from": string,"p_fixed_cost_id": string,"p_next_id": string,"p_org_id": string }; Returns: undefined
                           },
"sync_fiscal_ncm":
{ Args: { "p_codes": Json,"p_source_hash": string,"p_source_version": string }; Returns: Json
                           },
"undo_close_order":
{ Args: { "p_order_id": string,"p_org_id": string }; Returns: undefined
                           },
"update_customer":
{ Args: { "p_birth_date"?: string,"p_customer_id": string,"p_mobile": string,"p_name": string,"p_org_id": string }; Returns: undefined
                           },
"update_customer_profile":
{ Args: { "p_address": Json,"p_customer_id": string,"p_email": string,"p_ie_indicator"?: number,"p_legal_name"?: string,"p_org_id": string,"p_state_registration"?: string,"p_tax_id": string }; Returns: undefined
                           },
"update_org_role":
{ Args: { "p_description": string,"p_name": string,"p_org_id": string,"p_permissions": Json,"p_role_id": string }; Returns: undefined
                           },
"void_pos_sale":
{ Args: { "p_client_ref": string,"p_org_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "product_source": "official"|"external"|"org-contributed"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "product_source": ["official", "external", "org-contributed"]
          }
        }
} as const
