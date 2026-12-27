export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12.2.3"
  }
  public: {
    Tables: {
      admin_activity_log_settings: {
        Row: {
          enabled: boolean
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      admin_activity_logs: {
        Row: {
          action_description: string
          action_type: string
          admin_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
        }
        ComputedFields: never
        Insert: {
          action_description: string
          action_type: string
          admin_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
        }
        Update: {
          action_description?: string
          action_type?: string
          admin_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_activity_logs_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_calendar_events: {
        Row: {
          all_day: boolean | null
          attendees: string[] | null
          color: string | null
          created_at: string
          created_by: string | null
          description: string | null
          end_time: string
          id: string
          location: string | null
          start_time: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean | null
          attendees?: string[] | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_time: string
          id?: string
          location?: string | null
          start_time: string
          title: string
          updated_at?: string
        }
        Update: {
          all_day?: boolean | null
          attendees?: string[] | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_time?: string
          id?: string
          location?: string | null
          start_time?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_calendar_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_chat_messages: {
        Row: {
          content: string
          created_at: string
          file_url: string | null
          id: string
          is_read: boolean | null
          message_type: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          file_url?: string | null
          id?: string
          is_read?: boolean | null
          message_type?: string | null
          sender_id: string
        }
        Update: {
          content?: string
          created_at?: string
          file_url?: string | null
          id?: string
          is_read?: boolean | null
          message_type?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_departments: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          role_name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          role_name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          role_name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      admin_email_shares: {
        Row: {
          created_at: string
          email_id: string
          id: string
          owner_user_id: string
          shared_with_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_id: string
          id?: string
          owner_user_id: string
          shared_with_user_id: string
        }
        Update: {
          created_at?: string
          email_id?: string
          id?: string
          owner_user_id?: string
          shared_with_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_email_shares_email_id_fkey"
            columns: ["email_id"]
            isOneToOne: false
            referencedRelation: "admin_emails"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_emails: {
        Row: {
          account_email: string | null
          attachments: Json | null
          body: string
          created_at: string
          external_ref: string | null
          folder: string
          from_email: string
          from_name: string | null
          gmail_google_account_email: string | null
          gmail_mailbox_id: string | null
          gmail_owner_user_id: string | null
          gmail_scope: string | null
          html: string | null
          id: string
          is_read: boolean
          is_starred: boolean
          parent_id: string | null
          sender_id: string | null
          source: string
          subject: string
          to_email: string
          to_name: string | null
          trashed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_email?: string | null
          attachments?: Json | null
          body?: string
          created_at?: string
          external_ref?: string | null
          folder?: string
          from_email: string
          from_name?: string | null
          gmail_google_account_email?: string | null
          gmail_mailbox_id?: string | null
          gmail_owner_user_id?: string | null
          gmail_scope?: never
          html?: string | null
          id?: string
          is_read?: boolean
          is_starred?: boolean
          parent_id?: string | null
          sender_id?: string | null
          source?: string
          subject?: string
          to_email: string
          to_name?: string | null
          trashed_at?: string | null
          updated_at?: string
        }
        Update: {
          account_email?: string | null
          attachments?: Json | null
          body?: string
          created_at?: string
          external_ref?: string | null
          folder?: string
          from_email?: string
          from_name?: string | null
          gmail_google_account_email?: string | null
          gmail_mailbox_id?: string | null
          gmail_owner_user_id?: string | null
          gmail_scope?: never
          html?: string | null
          id?: string
          is_read?: boolean
          is_starred?: boolean
          parent_id?: string | null
          sender_id?: string | null
          source?: string
          subject?: string
          to_email?: string
          to_name?: string | null
          trashed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_emails_gmail_mailbox_id_fkey"
            columns: ["gmail_mailbox_id"]
            isOneToOne: false
            referencedRelation: "admin_mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_emails_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "admin_emails"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_emails_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_mailboxes: {
        Row: {
          access_level: string
          created_at: string
          id: string
          is_primary: boolean
          mailbox_email: string
          mailbox_provider: string
          provider_account_id: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_level?: string
          created_at?: string
          id?: string
          is_primary?: boolean
          mailbox_email: string
          mailbox_provider?: string
          provider_account_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_level?: string
          created_at?: string
          id?: string
          is_primary?: boolean
          mailbox_email?: string
          mailbox_provider?: string
          provider_account_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_menu_visibility: {
        Row: {
          id: string
          is_visible: boolean
          tab_key: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_visible?: boolean
          tab_key: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          id?: string
          is_visible?: boolean
          tab_key?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_menu_visibility_audit: {
        Row: {
          actor_user_id: string | null
          changed_at: string
          id: number
          new_is_visible: boolean | null
          old_is_visible: boolean | null
          operation: string
          tab_key: string
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          changed_at?: string
          id?: never
          new_is_visible?: boolean | null
          old_is_visible?: boolean | null
          operation: string
          tab_key: string
          target_user_id: string
        }
        Update: {
          actor_user_id?: string | null
          changed_at?: string
          id?: never
          new_is_visible?: boolean | null
          old_is_visible?: boolean | null
          operation?: string
          tab_key?: string
          target_user_id?: string
        }
        Relationships: []
      }
      admin_notes: {
        Row: {
          color: string | null
          content: string | null
          created_at: string
          created_by: string | null
          id: string
          is_pinned: boolean | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_pinned?: boolean | null
          title: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_pinned?: boolean | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_notices: {
        Row: {
          content: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean | null
          priority: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          priority?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          priority?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_notices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_permissions: {
        Row: {
          expires_at: string | null
          granted_at: string
          granted_by: string | null
          id: string
          permission_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          id?: string
          permission_key: string
          user_id: string
        }
        Update: {
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          id?: string
          permission_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
        ]
      }
      admin_presence: {
        Row: {
          id: string
          is_online: boolean | null
          last_seen: string | null
          status: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_online?: boolean | null
          last_seen?: string | null
          status?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          is_online?: boolean | null
          last_seen?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_presence_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_role_mailbox_access: {
        Row: {
          created_at: string
          id: string
          mailbox_email: string
          role_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mailbox_email: string
          role_name: string
        }
        Update: {
          created_at?: string
          id?: string
          mailbox_email?: string
          role_name?: string
        }
        Relationships: []
      }
      admin_roles: {
        Row: {
          expires_at: string | null
          granted_at: string
          granted_by: string | null
          id: string
          role_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          id?: string
          role_name: string
          user_id: string
        }
        Update: {
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          id?: string
          role_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_roles_role_name_fkey"
            columns: ["role_name"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["name"]
          },
        ]
      }
      admin_shared_files: {
        Row: {
          created_at: string
          description: string | null
          file_name: string
          file_size: number | null
          file_type: string | null
          file_url: string
          folder: string | null
          id: string
          is_public: boolean | null
          shared_with: string[] | null
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          file_name: string
          file_size?: number | null
          file_type?: string | null
          file_url: string
          folder?: string | null
          id?: string
          is_public?: boolean | null
          shared_with?: string[] | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          file_name?: string
          file_size?: number | null
          file_type?: string | null
          file_url?: string
          folder?: string | null
          id?: string
          is_public?: boolean | null
          shared_with?: string[] | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_shared_files_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_tasks: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          priority: string | null
          status: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: string | null
          status?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: string | null
          status?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          address: string | null
          cover_letter: string | null
          date_of_birth: string | null
          email: string
          experience: string | null
          full_name: string
          gender: string | null
          id: string
          local_government: string | null
          phone: string
          position: string | null
          resume_url: string | null
          state: string | null
          status: string | null
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          cover_letter?: string | null
          date_of_birth?: string | null
          email: string
          experience?: string | null
          full_name: string
          gender?: string | null
          id?: string
          local_government?: string | null
          phone: string
          position?: string | null
          resume_url?: string | null
          state?: string | null
          status?: string | null
          submitted_at?: string | null
        }
        Update: {
          address?: string | null
          cover_letter?: string | null
          date_of_birth?: string | null
          email?: string
          experience?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          local_government?: string | null
          phone?: string
          position?: string | null
          resume_url?: string | null
          state?: string | null
          status?: string | null
          submitted_at?: string | null
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          data_accessed: Json | null
          id: string
          operation: string
          table_name: string
          timestamp: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          data_accessed?: Json | null
          id?: string
          operation: string
          table_name: string
          timestamp?: string | null
          user_id?: string | null
        }
        Update: {
          data_accessed?: Json | null
          id?: string
          operation?: string
          table_name?: string
          timestamp?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      auth_carousel_slides: {
        Row: {
          created_at: string
          eyebrow: string
          id: string
          image_url: string
          is_active: boolean
          link: string | null
          sort_order: number
          subtitle: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          eyebrow?: string
          id?: string
          image_url: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          subtitle?: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          eyebrow?: string
          id?: string
          image_url?: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          subtitle?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      automation_secrets: {
        Row: {
          created_at: string
          is_active: boolean
          secret_hash: string
          secret_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_active?: boolean
          secret_hash: string
          secret_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          is_active?: boolean
          secret_hash?: string
          secret_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      bh_property_sales: {
        Row: {
          buyer_id: string
          commissioned_at: string
          created_at: string
          id: string
          order_id: string
          plot_id: string | null
          property_id: string
          property_price: number
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          commissioned_at?: string
          created_at?: string
          id?: string
          order_id: string
          plot_id?: string | null
          property_id: string
          property_price: number
        }
        Update: {
          buyer_id?: string
          commissioned_at?: string
          created_at?: string
          id?: string
          order_id?: string
          plot_id?: string | null
          property_id?: string
          property_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "bh_property_sales_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bh_property_sales_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "bh_property_sales_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      bh_realtor_promotions: {
        Row: {
          campaign_period_label: string | null
          content: string
          created_at: string
          created_by: string | null
          display_order: number
          ends_at: string | null
          id: string
          image_url: string | null
          slug: string
          starts_at: string
          status: string
          summary: string
          terms_and_conditions: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_period_label?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          display_order?: number
          ends_at?: string | null
          id?: string
          image_url?: string | null
          slug: string
          starts_at: string
          status?: string
          summary?: string
          terms_and_conditions?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          campaign_period_label?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          display_order?: number
          ends_at?: string | null
          id?: string
          image_url?: string | null
          slug?: string
          starts_at?: string
          status?: string
          summary?: string
          terms_and_conditions?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bh_realtor_promotions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bh_realtor_promotions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bh_subscription_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          paid_at: string
          paystack_reference: string | null
          status: string
          subscription_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          paid_at?: string
          paystack_reference?: string | null
          status?: string
          subscription_id: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          paid_at?: string
          paystack_reference?: string | null
          status?: string
          subscription_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bh_subscription_payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "bh_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      bh_subscriptions: {
        Row: {
          created_at: string
          estate_name: string
          estate_slug: string
          expected_end_date: string
          frequency: string
          id: string
          installment_amount: number
          next_due_date: string
          paid_amount: number
          paid_installments: number
          plot_size: string
          start_date: string
          status: string
          total_amount: number
          total_installments: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estate_name: string
          estate_slug: string
          expected_end_date: string
          frequency: string
          id?: string
          installment_amount: number
          next_due_date?: string
          paid_amount?: number
          paid_installments?: number
          plot_size: string
          start_date?: string
          status?: string
          total_amount: number
          total_installments: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          estate_name?: string
          estate_slug?: string
          expected_end_date?: string
          frequency?: string
          id?: string
          installment_amount?: number
          next_due_date?: string
          paid_amount?: number
          paid_installments?: number
          plot_size?: string
          start_date?: string
          status?: string
          total_amount?: number
          total_installments?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      BlogPost: {
        Row: {
          created_at: string
          Date: string | null
          email: string | null
          FirstName: string | null
          Header: string | null
          id: number
          LastName: string | null
          Post: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          Date?: string | null
          email?: string | null
          FirstName?: string | null
          Header?: string | null
          id?: number
          LastName?: string | null
          Post?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          Date?: string | null
          email?: string | null
          FirstName?: string | null
          Header?: string | null
          id?: number
          LastName?: string | null
          Post?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      bmc_agreement_acceptances: {
        Row: {
          acceptance_source: string
          accepted_at: string
          agreement_name: string
          agreement_version: string
          created_at: string
          id: string
          marketing_consent: boolean
          privacy_notice_acknowledged: boolean
          privacy_notice_version: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acceptance_source?: string
          accepted_at?: string
          agreement_name: string
          agreement_version: string
          created_at?: string
          id?: string
          marketing_consent?: boolean
          privacy_notice_acknowledged?: boolean
          privacy_notice_version?: string
          user_id: string
        }
        Update: {
          acceptance_source?: string
          accepted_at?: string
          agreement_name?: string
          agreement_version?: string
          created_at?: string
          id?: string
          marketing_consent?: boolean
          privacy_notice_acknowledged?: boolean
          privacy_notice_version?: string
          user_id?: string
        }
        Relationships: []
      }
      bmc_commission_payouts: {
        Row: {
          admin_fee_approval_reference: string | null
          administrative_fee_amount: number
          commission_id: string
          created_at: string
          deduction_note: string | null
          disclosed_at: string
          disclosed_by: string
          disclosure_confirmed: boolean
          gross_commission_amount: number
          id: string
          net_payable_amount: number | null
          paid_at: string
          paid_by: string
          payout_reference: string
          withholding_tax_amount: number
        }
        ComputedFields: never
        Insert: {
          admin_fee_approval_reference?: string | null
          administrative_fee_amount: number
          commission_id: string
          created_at?: string
          deduction_note?: string | null
          disclosed_at: string
          disclosed_by: string
          disclosure_confirmed: boolean
          gross_commission_amount: number
          id?: string
          net_payable_amount?: never
          paid_at: string
          paid_by: string
          payout_reference: string
          withholding_tax_amount: number
        }
        Update: {
          admin_fee_approval_reference?: string | null
          administrative_fee_amount?: number
          commission_id?: string
          created_at?: string
          deduction_note?: string | null
          disclosed_at?: string
          disclosed_by?: string
          disclosure_confirmed?: boolean
          gross_commission_amount?: number
          id?: string
          net_payable_amount?: never
          paid_at?: string
          paid_by?: string
          payout_reference?: string
          withholding_tax_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "bmc_commission_payouts_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: true
            referencedRelation: "bmc_division_commissions"
            referencedColumns: ["id"]
          },
        ]
      }
      bmc_division_commissions: {
        Row: {
          commission_amount: number
          commission_rate: number
          created_at: string
          division: string
          gross_customer_payment: number
          id: string
          paid_at: string | null
          paid_by: string | null
          payment_reference: string | null
          payout_reference: string | null
          referral_attribution_id: string
          referrer_user_id: string
          reversal_reason: string | null
          reversed_at: string | null
          source_record_id: string
          source_type: string
          status: string
        }
        ComputedFields: never
        Insert: {
          commission_amount: number
          commission_rate: number
          created_at?: string
          division: string
          gross_customer_payment: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_reference?: string | null
          payout_reference?: string | null
          referral_attribution_id: string
          referrer_user_id: string
          reversal_reason?: string | null
          reversed_at?: string | null
          source_record_id: string
          source_type: string
          status?: string
        }
        Update: {
          commission_amount?: number
          commission_rate?: number
          created_at?: string
          division?: string
          gross_customer_payment?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_reference?: string | null
          payout_reference?: string | null
          referral_attribution_id?: string
          referrer_user_id?: string
          reversal_reason?: string | null
          reversed_at?: string | null
          source_record_id?: string
          source_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bmc_division_commissions_referral_attribution_id_fkey"
            columns: ["referral_attribution_id"]
            isOneToOne: false
            referencedRelation: "bmc_division_referral_attributions"
            referencedColumns: ["id"]
          },
        ]
      }
      bmc_division_referral_attributions: {
        Row: {
          created_at: string
          division: string
          id: string
          referral_code_id: string
          referred_user_id: string | null
          referrer_user_id: string
          source_record_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          division: string
          id?: string
          referral_code_id: string
          referred_user_id?: string | null
          referrer_user_id: string
          source_record_id: string
          source_type: string
        }
        Update: {
          created_at?: string
          division?: string
          id?: string
          referral_code_id?: string
          referred_user_id?: string | null
          referrer_user_id?: string
          source_record_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "bmc_division_referral_attributions_referral_code_id_fkey"
            columns: ["referral_code_id"]
            isOneToOne: false
            referencedRelation: "bmc_division_referral_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      bmc_division_referral_codes: {
        Row: {
          application_id: string
          created_at: string
          division: string
          id: string
          is_active: boolean
          referral_code: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          created_at?: string
          division: string
          id?: string
          is_active?: boolean
          referral_code: string
          updated_at?: string
          user_id: string
        }
        Update: {
          application_id?: string
          created_at?: string
          division?: string
          id?: string
          is_active?: boolean
          referral_code?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bmc_division_referral_codes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "bmc_partner_divisions"
            referencedColumns: ["id"]
          },
        ]
      }
      bmc_identity_kyc: {
        Row: {
          created_at: string
          documents: NonNullable<Json>
          id: string
          identity_data: NonNullable<Json>
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          documents?: NonNullable<Json>
          id?: string
          identity_data?: NonNullable<Json>
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          documents?: NonNullable<Json>
          id?: string
          identity_data?: NonNullable<Json>
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      bmc_identity_kyc_audit: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          id: string
          kyc_id: string
          new_status: string
          previous_status: string | null
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          kyc_id: string
          new_status: string
          previous_status?: string | null
          reason?: string | null
          user_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          kyc_id?: string
          new_status?: string
          previous_status?: string | null
          reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bmc_identity_kyc_audit_kyc_id_fkey"
            columns: ["kyc_id"]
            isOneToOne: false
            referencedRelation: "bmc_identity_kyc"
            referencedColumns: ["id"]
          },
        ]
      }
      bmc_identity_referral_codes: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          referral_code: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          referral_code: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          referral_code?: string
          user_id?: string
        }
        Relationships: []
      }
      bmc_partner_division_audit: {
        Row: {
          actor_user_id: string | null
          application_id: string
          created_at: string
          division: string
          event_type: string
          id: string
          new_status: string
          previous_status: string | null
          review_note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          application_id: string
          created_at?: string
          division: string
          event_type: string
          id?: string
          new_status: string
          previous_status?: string | null
          review_note?: string | null
          user_id: string
        }
        Update: {
          actor_user_id?: string | null
          application_id?: string
          created_at?: string
          division?: string
          event_type?: string
          id?: string
          new_status?: string
          previous_status?: string | null
          review_note?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bmc_partner_division_audit_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "bmc_partner_divisions"
            referencedColumns: ["id"]
          },
        ]
      }
      bmc_partner_divisions: {
        Row: {
          application_status: string
          created_at: string
          division: string
          id: string
          requested_at: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_status?: string
          created_at?: string
          division: string
          id?: string
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          application_status?: string
          created_at?: string
          division?: string
          id?: string
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      bmc_travel_commission_payments: {
        Row: {
          booking_id: string
          gross_customer_payment: number
          id: string
          payment_reference: string
          payment_status: string
          recorded_at: string
          recorded_by: string
          reversal_reason: string | null
          reversed_at: string | null
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          gross_customer_payment: number
          id?: string
          payment_reference: string
          payment_status?: string
          recorded_at?: string
          recorded_by: string
          reversal_reason?: string | null
          reversed_at?: string | null
        }
        Update: {
          booking_id?: string
          gross_customer_payment?: number
          id?: string
          payment_reference?: string
          payment_status?: string
          recorded_at?: string
          recorded_by?: string
          reversal_reason?: string | null
          reversed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bmc_travel_commission_payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "travel_bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      business_audit_log: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          new_state: string | null
          previous_state: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          new_state?: string | null
          previous_state?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          new_state?: string | null
          previous_state?: string | null
        }
        Relationships: []
      }
      centertraining: {
        Row: {
          address: string
          center_leader_name: string
          center_name: string
          created_at: string
          email: string
          expected_attendance: number
          id: string
          phone_number: string
          training_date: string
          training_time: string
          updated_at: string
          venue_capacity: number
        }
        ComputedFields: never
        Insert: {
          address: string
          center_leader_name: string
          center_name: string
          created_at?: string
          email: string
          expected_attendance: number
          id?: string
          phone_number: string
          training_date: string
          training_time: string
          updated_at?: string
          venue_capacity: number
        }
        Update: {
          address?: string
          center_leader_name?: string
          center_name?: string
          created_at?: string
          email?: string
          expected_attendance?: number
          id?: string
          phone_number?: string
          training_date?: string
          training_time?: string
          updated_at?: string
          venue_capacity?: number
        }
        Relationships: []
      }
      client_allocations: {
        Row: {
          allocation_date: string | null
          allocation_letter_url: string | null
          allocation_status: string
          created_at: string
          created_by: string | null
          estate_id: string | null
          estate_name_snapshot: string
          estate_plot_id: string | null
          id: string
          last_notified_at: string | null
          last_notified_status: string | null
          location_snapshot: string | null
          notes: string | null
          order_id: string | null
          plot_id: string | null
          plot_label: string | null
          possession_date: string | null
          property_id: string | null
          source_reference: string | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allocation_date?: string | null
          allocation_letter_url?: string | null
          allocation_status?: string
          created_at?: string
          created_by?: string | null
          estate_id?: string | null
          estate_name_snapshot: string
          estate_plot_id?: string | null
          id?: string
          last_notified_at?: string | null
          last_notified_status?: string | null
          location_snapshot?: string | null
          notes?: string | null
          order_id?: string | null
          plot_id?: string | null
          plot_label?: string | null
          possession_date?: string | null
          property_id?: string | null
          source_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          allocation_date?: string | null
          allocation_letter_url?: string | null
          allocation_status?: string
          created_at?: string
          created_by?: string | null
          estate_id?: string | null
          estate_name_snapshot?: string
          estate_plot_id?: string | null
          id?: string
          last_notified_at?: string | null
          last_notified_status?: string | null
          location_snapshot?: string | null
          notes?: string | null
          order_id?: string | null
          plot_id?: string | null
          plot_label?: string | null
          possession_date?: string | null
          property_id?: string | null
          source_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_allocations_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estate"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_allocations_estate_plot_id_fkey"
            columns: ["estate_plot_id"]
            isOneToOne: false
            referencedRelation: "estate_plots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_allocations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "client_allocations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: {
          created_at: string | null
          email: string
          folder: string
          id: string
          message: string
          name: string
          phone: string
          responded: boolean | null
          responded_at: string | null
          responded_by: string | null
          subject: string
          trashed_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          folder?: string
          id?: string
          message: string
          name: string
          phone: string
          responded?: boolean | null
          responded_at?: string | null
          responded_by?: string | null
          subject: string
          trashed_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          folder?: string
          id?: string
          message?: string
          name?: string
          phone?: string
          responded?: boolean | null
          responded_at?: string | null
          responded_by?: string | null
          subject?: string
          trashed_at?: string | null
        }
        Relationships: []
      }
      contact_submissions: {
        Row: {
          created_at: string | null
          email: string
          id: string
          message: string
          name: string
          phone: string | null
          subject: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          id?: string
          message: string
          name: string
          phone?: string | null
          subject?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          id?: string
          message?: string
          name?: string
          phone?: string | null
          subject?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      content_items: {
        Row: {
          body: string | null
          category: string | null
          content_type: string
          created_at: string
          created_by: string | null
          cta_label: string | null
          display_order: number
          event_date: string | null
          event_location: string | null
          excerpt: string | null
          id: string
          image_url: string | null
          is_featured: boolean
          is_published: boolean
          link_url: string | null
          metadata: NonNullable<Json>
          page: string
          slug: string | null
          subtitle: string | null
          tags: string[] | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          category?: string | null
          content_type: string
          created_at?: string
          created_by?: string | null
          cta_label?: string | null
          display_order?: number
          event_date?: string | null
          event_location?: string | null
          excerpt?: string | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_published?: boolean
          link_url?: string | null
          metadata?: NonNullable<Json>
          page: string
          slug?: string | null
          subtitle?: string | null
          tags?: string[] | null
          title: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          category?: string | null
          content_type?: string
          created_at?: string
          created_by?: string | null
          cta_label?: string | null
          display_order?: number
          event_date?: string | null
          event_location?: string | null
          excerpt?: string | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_published?: boolean
          link_url?: string | null
          metadata?: NonNullable<Json>
          page?: string
          slug?: string | null
          subtitle?: string | null
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      crm_activities: {
        Row: {
          activity_type: string
          created_at: string
          created_by: string | null
          id: string
          journey_id: string | null
          lead_id: string | null
          notes: string | null
          outcome: string | null
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          activity_type: string
          created_at?: string
          created_by?: string | null
          id?: string
          journey_id?: string | null
          lead_id?: string | null
          notes?: string | null
          outcome?: string | null
          subject?: string | null
        }
        Update: {
          activity_type?: string
          created_at?: string
          created_by?: string | null
          id?: string
          journey_id?: string | null
          lead_id?: string | null
          notes?: string | null
          outcome?: string | null
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_journey_id_fkey"
            columns: ["journey_id"]
            isOneToOne: false
            referencedRelation: "service_journeys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_automation_campaigns: {
        Row: {
          audience_rules: NonNullable<Json>
          body: string
          campaign_key: string
          category: string
          cooldown_days: number
          created_at: string
          description: string | null
          enabled: boolean
          id: string
          last_run_at: string | null
          last_run_count: number
          last_run_status: string | null
          name: string
          schedule_time: string
          subject: string
          threshold_value: number | null
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          audience_rules?: NonNullable<Json>
          body: string
          campaign_key: string
          category?: string
          cooldown_days?: number
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          last_run_at?: string | null
          last_run_count?: number
          last_run_status?: string | null
          name: string
          schedule_time?: string
          subject: string
          threshold_value?: number | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          audience_rules?: NonNullable<Json>
          body?: string
          campaign_key?: string
          category?: string
          cooldown_days?: number
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          last_run_at?: string | null
          last_run_count?: number
          last_run_status?: string | null
          name?: string
          schedule_time?: string
          subject?: string
          threshold_value?: number | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      crm_follow_ups: {
        Row: {
          action_type: string
          cancelled_at: string | null
          completed_at: string | null
          completion_notes: string | null
          created_at: string
          created_by: string | null
          id: string
          lead_id: string
          notes: string | null
          scheduled_at: string
        }
        ComputedFields: never
        Insert: {
          action_type?: string
          cancelled_at?: string | null
          completed_at?: string | null
          completion_notes?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id: string
          notes?: string | null
          scheduled_at: string
        }
        Update: {
          action_type?: string
          cancelled_at?: string | null
          completed_at?: string | null
          completion_notes?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id?: string
          notes?: string | null
          scheduled_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_follow_ups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_follow_ups_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_lead_activities: {
        Row: {
          activity_type: string
          created_at: string
          created_by: string | null
          description: string
          id: string
          lead_id: string
        }
        ComputedFields: never
        Insert: {
          activity_type: string
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          lead_id: string
        }
        Update: {
          activity_type?: string
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          lead_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_lead_activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_lead_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_leads: {
        Row: {
          assigned_to: string | null
          closed_at: string | null
          closing_notes: string | null
          conversion_outcome: string | null
          conversion_value: number | null
          created_at: string
          customer_id: string | null
          email: string | null
          estate_id: string | null
          estate_interest: string | null
          id: string
          last_contacted_at: string | null
          listing_id: string | null
          name: string
          notes: string | null
          order_id: string | null
          outcome_reason: string | null
          payment_id: string | null
          phone: string | null
          priority: string
          source: string | null
          source_record_id: string | null
          source_record_type: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          closed_at?: string | null
          closing_notes?: string | null
          conversion_outcome?: string | null
          conversion_value?: number | null
          created_at?: string
          customer_id?: string | null
          email?: string | null
          estate_id?: string | null
          estate_interest?: string | null
          id?: string
          last_contacted_at?: string | null
          listing_id?: string | null
          name: string
          notes?: string | null
          order_id?: string | null
          outcome_reason?: string | null
          payment_id?: string | null
          phone?: string | null
          priority?: string
          source?: string | null
          source_record_id?: string | null
          source_record_type?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          closed_at?: string | null
          closing_notes?: string | null
          conversion_outcome?: string | null
          conversion_value?: number | null
          created_at?: string
          customer_id?: string | null
          email?: string | null
          estate_id?: string | null
          estate_interest?: string | null
          id?: string
          last_contacted_at?: string | null
          listing_id?: string | null
          name?: string
          notes?: string | null
          order_id?: string | null
          outcome_reason?: string | null
          payment_id?: string | null
          phone?: string | null
          priority?: string
          source?: string | null
          source_record_id?: string | null
          source_record_type?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_leads_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estate"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "crm_leads_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      documentation_types: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          price: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          price?: number
        }
        Relationships: []
      }
      email_accounts: {
        Row: {
          created_at: string
          id: string
          mailbox_email: string
          metadata: Json | null
          oauth_state: string | null
          provider: string
          scopes: string[]
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mailbox_email: string
          metadata?: Json | null
          oauth_state?: string | null
          provider: string
          scopes?: string[]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          mailbox_email?: string
          metadata?: Json | null
          oauth_state?: string | null
          provider?: string
          scopes?: string[]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      email_campaigns: {
        Row: {
          attachments: NonNullable<Json>
          body: string
          body_html: string | null
          created_at: string
          created_by: string | null
          failed_count: number | null
          id: string
          name: string
          recipient_emails: string[] | null
          recipient_filter: string | null
          scheduled_at: string | null
          sent_at: string | null
          sent_count: number | null
          status: string | null
          subject: string
          template_id: string | null
          total_recipients: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          body: string
          body_html?: string | null
          created_at?: string
          created_by?: string | null
          failed_count?: number | null
          id?: string
          name: string
          recipient_emails?: string[] | null
          recipient_filter?: string | null
          scheduled_at?: string | null
          sent_at?: string | null
          sent_count?: number | null
          status?: string | null
          subject: string
          template_id?: string | null
          total_recipients?: number | null
          updated_at?: string
        }
        Update: {
          attachments?: NonNullable<Json>
          body?: string
          body_html?: string | null
          created_at?: string
          created_by?: string | null
          failed_count?: number | null
          id?: string
          name?: string
          recipient_emails?: string[] | null
          recipient_filter?: string | null
          scheduled_at?: string | null
          sent_at?: string | null
          sent_count?: number | null
          status?: string | null
          subject?: string
          template_id?: string | null
          total_recipients?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      email_delivery_events: {
        Row: {
          attempt_count: number
          bounced_at: string | null
          clicked_at: string | null
          complained_at: string | null
          created_at: string
          delayed_at: string | null
          delivered_at: string | null
          error_message: string | null
          event_key: string
          gmail_google_account_email: string | null
          gmail_mailbox_id: string | null
          gmail_owner_user_id: string | null
          id: string
          last_provider_event_type: string | null
          metadata: NonNullable<Json>
          opened_at: string | null
          payload: NonNullable<Json>
          provider: string
          provider_message_id: string | null
          queued_at: string
          recipient_email: string
          recipient_name: string | null
          recipient_user_id: string | null
          retryable: boolean
          sender_email: string | null
          sender_name: string | null
          sent_at: string | null
          source_function: string | null
          source_reference: string | null
          status: string
          subject: string | null
          template_key: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          bounced_at?: string | null
          clicked_at?: string | null
          complained_at?: string | null
          created_at?: string
          delayed_at?: string | null
          delivered_at?: string | null
          error_message?: string | null
          event_key: string
          gmail_google_account_email?: string | null
          gmail_mailbox_id?: string | null
          gmail_owner_user_id?: string | null
          id?: string
          last_provider_event_type?: string | null
          metadata?: NonNullable<Json>
          opened_at?: string | null
          payload?: NonNullable<Json>
          provider?: string
          provider_message_id?: string | null
          queued_at?: string
          recipient_email: string
          recipient_name?: string | null
          recipient_user_id?: string | null
          retryable?: boolean
          sender_email?: string | null
          sender_name?: string | null
          sent_at?: string | null
          source_function?: string | null
          source_reference?: string | null
          status?: string
          subject?: string | null
          template_key?: string | null
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          bounced_at?: string | null
          clicked_at?: string | null
          complained_at?: string | null
          created_at?: string
          delayed_at?: string | null
          delivered_at?: string | null
          error_message?: string | null
          event_key?: string
          gmail_google_account_email?: string | null
          gmail_mailbox_id?: string | null
          gmail_owner_user_id?: string | null
          id?: string
          last_provider_event_type?: string | null
          metadata?: NonNullable<Json>
          opened_at?: string | null
          payload?: NonNullable<Json>
          provider?: string
          provider_message_id?: string | null
          queued_at?: string
          recipient_email?: string
          recipient_name?: string | null
          recipient_user_id?: string | null
          retryable?: boolean
          sender_email?: string | null
          sender_name?: string | null
          sent_at?: string | null
          source_function?: string | null
          source_reference?: string | null
          status?: string
          subject?: string | null
          template_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_delivery_events_gmail_mailbox_id_fkey"
            columns: ["gmail_mailbox_id"]
            isOneToOne: false
            referencedRelation: "admin_mailboxes"
            referencedColumns: ["id"]
          },
        ]
      }
      email_delivery_webhook_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          provider: string
          provider_event_id: string
          provider_message_id: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          provider?: string
          provider_event_id: string
          provider_message_id?: string | null
          received_at?: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          provider?: string
          provider_event_id?: string
          provider_message_id?: string | null
          received_at?: string
        }
        Relationships: []
      }
      email_logs: {
        Row: {
          body: string
          created_at: string
          folder: string
          id: string
          recipient_email: string
          recipient_name: string | null
          sender_id: string | null
          sent_at: string
          status: string
          subject: string
          trashed_at: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          folder?: string
          id?: string
          recipient_email: string
          recipient_name?: string | null
          sender_id?: string | null
          sent_at?: string
          status?: string
          subject: string
          trashed_at?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          folder?: string
          id?: string
          recipient_email?: string
          recipient_name?: string | null
          sender_id?: string | null
          sent_at?: string
          status?: string
          subject?: string
          trashed_at?: string | null
        }
        Relationships: []
      }
      email_message_assignment_history: {
        Row: {
          action: string
          assignment_id: string
          changed_at: string
          changed_by: string
          id: string
          mailbox_email: string
          message_id: string
          message_source: string
          new_assignee: string | null
          new_status: string | null
          previous_assignee: string | null
          previous_status: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          assignment_id: string
          changed_at?: string
          changed_by: string
          id?: string
          mailbox_email: string
          message_id: string
          message_source: string
          new_assignee?: string | null
          new_status?: string | null
          previous_assignee?: string | null
          previous_status?: string | null
        }
        Update: {
          action?: string
          assignment_id?: string
          changed_at?: string
          changed_by?: string
          id?: string
          mailbox_email?: string
          message_id?: string
          message_source?: string
          new_assignee?: string | null
          new_status?: string | null
          previous_assignee?: string | null
          previous_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_message_assignment_history_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "email_message_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_message_assignment_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_message_assignment_history_new_assignee_fkey"
            columns: ["new_assignee"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_message_assignment_history_previous_assignee_fkey"
            columns: ["previous_assignee"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_message_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string
          assigned_to: string | null
          id: string
          mailbox_email: string
          message_id: string
          message_source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by: string
          assigned_to?: string | null
          id?: string
          mailbox_email: string
          message_id: string
          message_source: string
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string
          assigned_to?: string | null
          id?: string
          mailbox_email?: string
          message_id?: string
          message_source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_message_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_message_assignments_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_preferences: {
        Row: {
          account_updates_enabled: boolean
          marketing_enabled: boolean
          property_updates_enabled: boolean
          training_enabled: boolean
          travel_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_updates_enabled?: boolean
          marketing_enabled?: boolean
          property_updates_enabled?: boolean
          training_enabled?: boolean
          travel_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          account_updates_enabled?: boolean
          marketing_enabled?: boolean
          property_updates_enabled?: boolean
          training_enabled?: boolean
          travel_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      email_sessions: {
        Row: {
          access_token_encrypted: string | null
          created_at: string
          expires_at: string | null
          id: string
          is_active: boolean
          last_validated_at: string | null
          mailbox_email: string
          provider: string
          refresh_token_encrypted: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_encrypted?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          last_validated_at?: string | null
          mailbox_email: string
          provider: string
          refresh_token_encrypted?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token_encrypted?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          last_validated_at?: string | null
          mailbox_email?: string
          provider?: string
          refresh_token_encrypted?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          body: string
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          is_default: boolean | null
          name: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          subject: string
          updated_at?: string
        }
        Update: {
          body?: string
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      estate: {
        Row: {
          actual_price: number | null
          annual_rent: number | null
          bathrooms: number | null
          bedrooms: number | null
          created_at: string | null
          description: string | null
          id: string
          is_for_rent: boolean | null
          is_for_sale: boolean | null
          is_sold_out: boolean | null
          location: string | null
          media: string[] | null
          monthly_rent: number | null
          name: string
          phase: number | null
          prelaunch_price: number | null
          promo_price: number | null
          property_category: string | null
          scheme: number | null
          size: number | null
          size_unit: string | null
          sold_plots: number | null
          sub_form: string | null
          subscription_form_url: string | null
          title: string | null
          total_plots: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          actual_price?: number | null
          annual_rent?: number | null
          bathrooms?: number | null
          bedrooms?: number | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_for_rent?: boolean | null
          is_for_sale?: boolean | null
          is_sold_out?: boolean | null
          location?: string | null
          media?: string[] | null
          monthly_rent?: number | null
          name: string
          phase?: number | null
          prelaunch_price?: number | null
          promo_price?: number | null
          property_category?: string | null
          scheme?: number | null
          size?: number | null
          size_unit?: string | null
          sold_plots?: number | null
          sub_form?: string | null
          subscription_form_url?: string | null
          title?: string | null
          total_plots?: number | null
          type?: string | null
        }
        Update: {
          actual_price?: number | null
          annual_rent?: number | null
          bathrooms?: number | null
          bedrooms?: number | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_for_rent?: boolean | null
          is_for_sale?: boolean | null
          is_sold_out?: boolean | null
          location?: string | null
          media?: string[] | null
          monthly_rent?: number | null
          name?: string
          phase?: number | null
          prelaunch_price?: number | null
          promo_price?: number | null
          property_category?: string | null
          scheme?: number | null
          size?: number | null
          size_unit?: string | null
          sold_plots?: number | null
          sub_form?: string | null
          subscription_form_url?: string | null
          title?: string | null
          total_plots?: number | null
          type?: string | null
        }
        Relationships: []
      }
      estate_blocks: {
        Row: {
          block_code: string
          block_name: string | null
          created_at: string
          created_by: string | null
          estate_id: string
          id: string
          notes: string | null
          survey_reference: string | null
          updated_at: string
          updated_by: string | null
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          block_code: string
          block_name?: string | null
          created_at?: string
          created_by?: string | null
          estate_id: string
          id?: string
          notes?: string | null
          survey_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          block_code?: string
          block_name?: string | null
          created_at?: string
          created_by?: string | null
          estate_id?: string
          id?: string
          notes?: string | null
          survey_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estate_blocks_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estate"
            referencedColumns: ["id"]
          },
        ]
      }
      estate_doc_pricing: {
        Row: {
          created_at: string
          deed_of_assignment: number | null
          estate_id: string
          id: string
          plot_demarcation: number | null
          plot_maintenance_fee: number | null
          survey_plan: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deed_of_assignment?: number | null
          estate_id: string
          id?: string
          plot_demarcation?: number | null
          plot_maintenance_fee?: number | null
          survey_plan?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deed_of_assignment?: number | null
          estate_id?: string
          id?: string
          plot_demarcation?: number | null
          plot_maintenance_fee?: number | null
          survey_plan?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estate_doc_pricing_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: true
            referencedRelation: "estate"
            referencedColumns: ["id"]
          },
        ]
      }
      estate_documentation_payments: {
        Row: {
          amount: number
          created_at: string
          documentation_type_id: string | null
          estate_id: string
          id: string
          is_bundle: boolean | null
          order_id: string | null
          plot_count: number
          reference: string | null
          status: string
          total_bundle_amount: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          documentation_type_id?: string | null
          estate_id: string
          id?: string
          is_bundle?: boolean | null
          order_id?: string | null
          plot_count?: number
          reference?: string | null
          status?: string
          total_bundle_amount?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          documentation_type_id?: string | null
          estate_id?: string
          id?: string
          is_bundle?: boolean | null
          order_id?: string | null
          plot_count?: number
          reference?: string | null
          status?: string
          total_bundle_amount?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estate_documentation_payments_documentation_type_id_fkey"
            columns: ["documentation_type_id"]
            isOneToOne: false
            referencedRelation: "documentation_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estate_documentation_payments_documentation_type_id_fkey"
            columns: ["documentation_type_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["documentation_type_id"]
          },
        ]
      }
      estate_other_payments: {
        Row: {
          amount: number
          created_at: string
          description: string | null
          estate_id: string
          id: string
          is_active: boolean | null
          payment_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          description?: string | null
          estate_id: string
          id?: string
          is_active?: boolean | null
          payment_name: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          description?: string | null
          estate_id?: string
          id?: string
          is_active?: boolean | null
          payment_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estate_other_payments_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estate"
            referencedColumns: ["id"]
          },
        ]
      }
      estate_fee_obligations: {
        Row: {
          amount_due: number
          unit_amount: number | null
          plot_count: number | null
          is_per_plot: boolean | null
          created_at: string
          created_by: string
          currency: string
          due_date: string | null
          estate_id: string
          fee_name: string
          id: string
          notes: string | null
          order_id: string
          source_fee_id: string | null
          status: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          amount_due: number
          unit_amount?: number | null
          plot_count?: number | null
          is_per_plot?: boolean | null
          created_at?: string
          created_by: string
          currency?: string
          due_date?: string | null
          estate_id: string
          fee_name: string
          id?: string
          notes?: string | null
          order_id: string
          source_fee_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          amount_due?: number
          unit_amount?: number | null
          plot_count?: number | null
          is_per_plot?: boolean | null
          created_at?: string
          created_by?: string
          currency?: string
          due_date?: string | null
          estate_id?: string
          fee_name?: string
          id?: string
          notes?: string | null
          order_id?: string
          source_fee_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          { foreignKeyName: "estate_fee_obligations_order_id_fkey"; columns: ["order_id"]; isOneToOne: false; referencedRelation: "orders"; referencedColumns: ["id"] },
          { foreignKeyName: "estate_fee_obligations_estate_id_fkey"; columns: ["estate_id"]; isOneToOne: false; referencedRelation: "estate"; referencedColumns: ["id"] },
          { foreignKeyName: "estate_fee_obligations_source_fee_id_fkey"; columns: ["source_fee_id"]; isOneToOne: false; referencedRelation: "estate_other_payments"; referencedColumns: ["id"] },
        ]
      }
      estate_fee_payments: {
        Row: {
          admin_note: string | null
          amount: number
          created_at: string
          id: string
          obligation_id: string
          payment_method: string
          receipt_path: string | null
          status: string
          submitted_at: string
          transfer_date: string
          transfer_reference: string
          updated_at: string
          user_id: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          admin_note?: string | null
          amount: number
          created_at?: string
          id?: string
          obligation_id: string
          payment_method?: string
          receipt_path?: string | null
          status?: string
          submitted_at?: string
          transfer_date: string
          transfer_reference: string
          updated_at?: string
          user_id: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          admin_note?: string | null
          amount?: number
          created_at?: string
          id?: string
          obligation_id?: string
          payment_method?: string
          receipt_path?: string | null
          status?: string
          submitted_at?: string
          transfer_date?: string
          transfer_reference?: string
          updated_at?: string
          user_id?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          { foreignKeyName: "estate_fee_payments_obligation_id_fkey"; columns: ["obligation_id"]; isOneToOne: false; referencedRelation: "estate_fee_obligations"; referencedColumns: ["id"] },
        ]
      }
      estate_fee_payment_events: {
        Row: {
          action: string
          actor_id: string | null
          amount: number
          created_at: string
          id: string
          new_status: string
          note: string | null
          obligation_id: string
          payment_id: string
          previous_status: string | null
          user_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          amount: number
          created_at?: string
          id?: string
          new_status: string
          note?: string | null
          obligation_id: string
          payment_id: string
          previous_status?: string | null
          user_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          amount?: number
          created_at?: string
          id?: string
          new_status?: string
          note?: string | null
          obligation_id?: string
          payment_id?: string
          previous_status?: string | null
          user_id?: string
        }
        Relationships: [
          { foreignKeyName: "estate_fee_payment_events_payment_id_fkey"; columns: ["payment_id"]; isOneToOne: false; referencedRelation: "estate_fee_payments"; referencedColumns: ["id"] },
          { foreignKeyName: "estate_fee_payment_events_obligation_id_fkey"; columns: ["obligation_id"]; isOneToOne: false; referencedRelation: "estate_fee_obligations"; referencedColumns: ["id"] },
        ]
      }
      estate_plot_status_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: string
          new_status: string
          plot_id: string
          previous_status: string | null
          reason: string | null
          source_reference: string | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_status: string
          plot_id: string
          previous_status?: string | null
          reason?: string | null
          source_reference?: string | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_status?: string
          plot_id?: string
          previous_status?: string | null
          reason?: string | null
          source_reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estate_plot_status_history_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "estate_plots"
            referencedColumns: ["id"]
          },
        ]
      }
      estate_plots: {
        Row: {
          area: number | null
          area_unit: string | null
          block_id: string
          created_at: string
          created_by: string | null
          estate_id: string
          id: string
          notes: string | null
          plot_number: string
          plot_status: string
          source_reference: string | null
          survey_reference: string | null
          updated_at: string
          updated_by: string | null
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          area?: number | null
          area_unit?: string | null
          block_id: string
          created_at?: string
          created_by?: string | null
          estate_id: string
          id?: string
          notes?: string | null
          plot_number: string
          plot_status?: string
          source_reference?: string | null
          survey_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          area?: number | null
          area_unit?: string | null
          block_id?: string
          created_at?: string
          created_by?: string | null
          estate_id?: string
          id?: string
          notes?: string | null
          plot_number?: string
          plot_status?: string
          source_reference?: string | null
          survey_reference?: string | null
          updated_at?: string
          updated_by?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estate_plots_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "estate_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estate_plots_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estate"
            referencedColumns: ["id"]
          },
        ]
      }
      estate_subscription_counters: {
        Row: {
          created_at: string
          estate_code: string
          estate_key: string
          next_number: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estate_code: string
          estate_key: string
          next_number?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          estate_code?: string
          estate_key?: string
          next_number?: number
          updated_at?: string
        }
        Relationships: []
      }
      estate_subscriptions: {
        Row: {
          amount: number
          created_at: string
          estate_code: string
          estate_id: string | null
          estate_name: string
          id: string
          order_id: string | null
          payment_plan: string | null
          payment_request_id: string | null
          subscribed_at: string
          subscription_number: string
          subscription_status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          estate_code: string
          estate_id?: string | null
          estate_name: string
          id?: string
          order_id?: string | null
          payment_plan?: string | null
          payment_request_id?: string | null
          subscribed_at?: string
          subscription_number: string
          subscription_status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          estate_code?: string
          estate_id?: string | null
          estate_name?: string
          id?: string
          order_id?: string | null
          payment_plan?: string | null
          payment_request_id?: string | null
          subscribed_at?: string
          subscription_number?: string
          subscription_status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      failed_login_attempts: {
        Row: {
          attempted_at: string
          created_at: string
          email: string
          id: string
          ip_address: string | null
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          created_at?: string
          email: string
          id?: string
          ip_address?: string | null
        }
        Update: {
          attempted_at?: string
          created_at?: string
          email?: string
          id?: string
          ip_address?: string | null
        }
        Relationships: []
      }
      gallery_media_items: {
        Row: {
          caption: string | null
          created_at: string
          created_by: string | null
          display_order: number
          event_description: string | null
          id: string
          is_published: boolean
          media_type: string
          media_url: string
          poster_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          created_by?: string | null
          display_order?: number
          event_description?: string | null
          id?: string
          is_published?: boolean
          media_type: string
          media_url: string
          poster_url?: string | null
          updated_at?: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          created_by?: string | null
          display_order?: number
          event_description?: string | null
          id?: string
          is_published?: boolean
          media_type?: string
          media_url?: string
          poster_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      gmail_auto_ack_events: {
        Row: {
          attempts: number
          gmail_message_id: string
          id: string
          last_error: string | null
          lease_expires_at: string | null
          mailbox_id: string
          provider_message_id: string | null
          received_at: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          gmail_message_id: string
          id?: string
          last_error?: string | null
          lease_expires_at?: string | null
          mailbox_id: string
          provider_message_id?: string | null
          received_at?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          gmail_message_id?: string
          id?: string
          last_error?: string | null
          lease_expires_at?: string | null
          mailbox_id?: string
          provider_message_id?: string | null
          received_at?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gmail_auto_ack_events_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "admin_mailboxes"
            referencedColumns: ["id"]
          },
        ]
      }
      gmail_oauth_state: {
        Row: {
          created_at: string
          mailbox_email: string | null
          mailbox_id: string | null
          requested_by: string | null
          state: string
          used: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          mailbox_email?: string | null
          mailbox_id?: string | null
          requested_by?: string | null
          state: string
          used?: boolean
        }
        Update: {
          created_at?: string
          mailbox_email?: string | null
          mailbox_id?: string | null
          requested_by?: string | null
          state?: string
          used?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "gmail_oauth_state_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "admin_mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gmail_oauth_state_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gmail_oauth_tokens: {
        Row: {
          access_token: string
          connected_by: string | null
          created_at: string
          email: string
          encrypted_access_token: string | null
          encrypted_refresh_token: string | null
          expires_at: string
          gmail_auto_ack_enabled: boolean
          gmail_auto_ack_last_error: string | null
          gmail_granted_scopes: string[]
          gmail_history_cursor: string | null
          google_account_email: string | null
          id: string
          is_active: boolean
          mailbox_id: string | null
          refresh_token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          connected_by?: string | null
          created_at?: string
          email: string
          encrypted_access_token?: string | null
          encrypted_refresh_token?: string | null
          expires_at: string
          gmail_auto_ack_enabled?: boolean
          gmail_auto_ack_last_error?: string | null
          gmail_granted_scopes?: string[]
          gmail_history_cursor?: string | null
          google_account_email?: string | null
          id?: string
          is_active?: boolean
          mailbox_id?: string | null
          refresh_token: string
          updated_at?: string
        }
        Update: {
          access_token?: string
          connected_by?: string | null
          created_at?: string
          email?: string
          encrypted_access_token?: string | null
          encrypted_refresh_token?: string | null
          expires_at?: string
          gmail_auto_ack_enabled?: boolean
          gmail_auto_ack_last_error?: string | null
          gmail_granted_scopes?: string[]
          gmail_history_cursor?: string | null
          google_account_email?: string | null
          id?: string
          is_active?: boolean
          mailbox_id?: string | null
          refresh_token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gmail_oauth_tokens_connected_by_fkey"
            columns: ["connected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gmail_oauth_tokens_mailbox_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "admin_mailboxes"
            referencedColumns: ["id"]
          },
        ]
      }
      hero_slides: {
        Row: {
          created_at: string
          display_order: number
          id: string
          image_url: string
          is_active: boolean
          subtitle: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          image_url: string
          is_active?: boolean
          subtitle?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          image_url?: string
          is_active?: boolean
          subtitle?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      hidden_properties: {
        Row: {
          created_at: string | null
          id: string
          property_ids: string[]
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          property_ids?: string[]
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          property_ids?: string[]
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      hr_daily_reports: {
        Row: {
          challenges: string
          evidence_url: string | null
          id: string
          next_actions: string
          report_date: string
          staff_user_id: string
          submitted_at: string
          support_required: string
          tasks_completed: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          challenges?: string
          evidence_url?: string | null
          id?: string
          next_actions?: string
          report_date?: string
          staff_user_id: string
          submitted_at?: string
          support_required?: string
          tasks_completed?: string
          updated_at?: string
        }
        Update: {
          challenges?: string
          evidence_url?: string | null
          id?: string
          next_actions?: string
          report_date?: string
          staff_user_id?: string
          submitted_at?: string
          support_required?: string
          tasks_completed?: string
          updated_at?: string
        }
        Relationships: []
      }
      hr_job_descriptions: {
        Row: {
          created_at: string
          created_by: string | null
          department: string
          id: string
          is_active: boolean
          monthly_deliverables: string[]
          performance_measures: string[]
          purpose: string | null
          responsibilities: string[]
          role_name: string
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          department: string
          id?: string
          is_active?: boolean
          monthly_deliverables?: string[]
          performance_measures?: string[]
          purpose?: string | null
          responsibilities?: string[]
          role_name: string
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department?: string
          id?: string
          is_active?: boolean
          monthly_deliverables?: string[]
          performance_measures?: string[]
          purpose?: string | null
          responsibilities?: string[]
          role_name?: string
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      hr_staff_directory: {
        Row: {
          created_at: string
          created_by: string | null
          department: string
          email: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          emergency_contact_relationship: string | null
          employee_code: string | null
          employment_status: string
          first_name: string
          id: string
          job_title: string
          last_name: string
          notes: string | null
          phone: string | null
          reports_to: string | null
          role_name: string | null
          start_date: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          department?: string
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relationship?: string | null
          employee_code?: string | null
          employment_status?: string
          first_name: string
          id?: string
          job_title: string
          last_name: string
          notes?: string | null
          phone?: string | null
          reports_to?: string | null
          role_name?: string | null
          start_date?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department?: string
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relationship?: string | null
          employee_code?: string | null
          employment_status?: string
          first_name?: string
          id?: string
          job_title?: string
          last_name?: string
          notes?: string | null
          phone?: string | null
          reports_to?: string | null
          role_name?: string | null
          start_date?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hr_staff_directory_reports_to_fkey"
            columns: ["reports_to"]
            isOneToOne: false
            referencedRelation: "hr_staff_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_tasks: {
        Row: {
          assigned_to: string | null
          blocker: string | null
          completed_at: string | null
          completion_notes: string | null
          created_at: string
          created_by: string | null
          department: string
          description: string | null
          due_date: string | null
          evidence_url: string | null
          id: string
          priority: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          blocker?: string | null
          completed_at?: string | null
          completion_notes?: string | null
          created_at?: string
          created_by?: string | null
          department?: string
          description?: string | null
          due_date?: string | null
          evidence_url?: string | null
          id?: string
          priority?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_to?: string | null
          blocker?: string | null
          completed_at?: string | null
          completion_notes?: string | null
          created_at?: string
          created_by?: string | null
          department?: string
          description?: string | null
          due_date?: string | null
          evidence_url?: string | null
          id?: string
          priority?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      inactive_account_reminders: {
        Row: {
          created_at: string
          email: string
          error_message: string | null
          last_login_at: string | null
          last_sent_at: string | null
          resend_id: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          error_message?: string | null
          last_login_at?: string | null
          last_sent_at?: string | null
          resend_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          error_message?: string | null
          last_login_at?: string | null
          last_sent_at?: string | null
          resend_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      inspection_bookings: {
        Row: {
          created_at: string
          crm_lead_id: string | null
          email: string | null
          estate_name: string
          id: string
          inspection_date: string
          inspection_time: string
          message: string | null
          service_journey_id: string | null
          status: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          crm_lead_id?: string | null
          email?: string | null
          estate_name: string
          id?: string
          inspection_date: string
          inspection_time: string
          message?: string | null
          service_journey_id?: string | null
          status?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          crm_lead_id?: string | null
          email?: string | null
          estate_name?: string
          id?: string
          inspection_date?: string
          inspection_time?: string
          message?: string | null
          service_journey_id?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_bookings_crm_lead_id_fkey"
            columns: ["crm_lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_bookings_service_journey_id_fkey"
            columns: ["service_journey_id"]
            isOneToOne: false
            referencedRelation: "service_journeys"
            referencedColumns: ["id"]
          },
        ]
      }
      leo_conversations: {
        Row: {
          actor_type: string
          created_at: string
          crm_lead_id: string | null
          id: string
          last_intent: string | null
          owner_id: string | null
          service_journey_id: string | null
          service_type: string | null
          status: string
          tracking_number: string
          updated_at: string
          visitor_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_type: string
          created_at?: string
          crm_lead_id?: string | null
          id?: string
          last_intent?: string | null
          owner_id?: string | null
          service_journey_id?: string | null
          service_type?: string | null
          status?: string
          tracking_number: string
          updated_at?: string
          visitor_session_id?: string | null
        }
        Update: {
          actor_type?: string
          created_at?: string
          crm_lead_id?: string | null
          id?: string
          last_intent?: string | null
          owner_id?: string | null
          service_journey_id?: string | null
          service_type?: string | null
          status?: string
          tracking_number?: string
          updated_at?: string
          visitor_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leo_conversations_crm_lead_id_fkey"
            columns: ["crm_lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leo_conversations_service_journey_id_fkey"
            columns: ["service_journey_id"]
            isOneToOne: false
            referencedRelation: "service_journeys"
            referencedColumns: ["id"]
          },
        ]
      }
      leo_knowledge_chunks: {
        Row: {
          chunk_index: number
          content: string
          created_at: string
          document_id: string
          heading: string | null
          id: string
          search_vector: unknown
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          created_at?: string
          document_id: string
          heading?: string | null
          id?: string
          search_vector?: never
        }
        Update: {
          chunk_index?: number
          content?: string
          created_at?: string
          document_id?: string
          heading?: string | null
          id?: string
          search_vector?: never
        }
        Relationships: [
          {
            foreignKeyName: "leo_knowledge_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "leo_knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      leo_knowledge_documents: {
        Row: {
          allowed_roles: string[]
          audience: string
          content: string
          created_at: string
          created_by: string | null
          id: string
          metadata: NonNullable<Json>
          source_url: string | null
          status: string
          title: string
          topics: string[]
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          allowed_roles?: string[]
          audience?: string
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: NonNullable<Json>
          source_url?: string | null
          status?: string
          title: string
          topics?: string[]
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          allowed_roles?: string[]
          audience?: string
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: NonNullable<Json>
          source_url?: string | null
          status?: string
          title?: string
          topics?: string[]
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: []
      }
      leo_knowledge_source_sync: {
        Row: {
          created_at: string
          document_id: string
          id: string
          last_checked_at: string | null
          last_error: string | null
          pending_content: string | null
          pending_detected_at: string | null
          pending_hash: string | null
          pending_title: string | null
          source_hash: string | null
          source_url: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id: string
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          pending_content?: string | null
          pending_detected_at?: string | null
          pending_hash?: string | null
          pending_title?: string | null
          source_hash?: string | null
          source_url: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          document_id?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          pending_content?: string | null
          pending_detected_at?: string | null
          pending_hash?: string | null
          pending_title?: string | null
          source_hash?: string | null
          source_url?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leo_knowledge_source_sync_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: true
            referencedRelation: "leo_knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      leo_knowledge_versions: {
        Row: {
          allowed_roles: string[]
          audience: string
          change_summary: string | null
          change_type: string
          changed_by: string | null
          content: string
          created_at: string
          document_id: string
          id: string
          source_url: string | null
          status: string
          title: string
          topics: string[]
          version: number
        }
        ComputedFields: never
        Insert: {
          allowed_roles?: string[]
          audience: string
          change_summary?: string | null
          change_type?: string
          changed_by?: string | null
          content: string
          created_at?: string
          document_id: string
          id?: string
          source_url?: string | null
          status: string
          title: string
          topics?: string[]
          version: number
        }
        Update: {
          allowed_roles?: string[]
          audience?: string
          change_summary?: string | null
          change_type?: string
          changed_by?: string | null
          content?: string
          created_at?: string
          document_id?: string
          id?: string
          source_url?: string | null
          status?: string
          title?: string
          topics?: string[]
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "leo_knowledge_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "leo_knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      leo_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          owner_id: string | null
          role: string
          visitor_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          owner_id?: string | null
          role: string
          visitor_session_id?: string | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          owner_id?: string | null
          role?: string
          visitor_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leo_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "leo_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      leo_public_rate_limits: {
        Row: {
          message_count: number
          rate_key: string
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          message_count?: number
          rate_key: string
          updated_at?: string
          window_started_at: string
        }
        Update: {
          message_count?: number
          rate_key?: string
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      listing_contacts: {
        Row: {
          created_at: string
          listing_id: string
          owner_email: string | null
          owner_name: string | null
          owner_phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_contacts_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listings: {
        Row: {
          address: string | null
          amenities: string[] | null
          annual_rent: number | null
          approved_at: string | null
          approved_by: string | null
          bathrooms: number | null
          bedrooms: number | null
          built_sqm: number | null
          city: string | null
          created_at: string | null
          created_by: string | null
          deposit_amount: number | null
          description: string | null
          drone_footage: string[] | null
          encumbrances: string | null
          estate: string | null
          floor_plans: string[] | null
          hoa_fees: number | null
          hotspot: string | null
          id: string
          is_featured: boolean | null
          is_published: boolean | null
          land_sqm: number | null
          latitude: number | null
          listing_start_date: string | null
          longitude: number | null
          maintenance_fees: number | null
          max_rental_months: number | null
          min_rental_months: number | null
          moderation_status: string
          monthly_rent: number | null
          owner_email: string | null
          owner_name: string | null
          owner_phone: string | null
          ownership_status: string | null
          parking: number | null
          parking_type: string | null
          payment_options: string[] | null
          photos: string[] | null
          price_amount: number
          price_currency: string
          price_negotiable: boolean | null
          price_period: string
          property_type: string
          region: string
          rejection_reason: string | null
          roi_percent: number | null
          special_notes: string | null
          submitted_at: string | null
          tax_status: string | null
          title: string
          tour_3d_url: string | null
          updated_at: string | null
          video_tours: string[] | null
          year_built: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          amenities?: string[] | null
          annual_rent?: number | null
          approved_at?: string | null
          approved_by?: string | null
          bathrooms?: number | null
          bedrooms?: number | null
          built_sqm?: number | null
          city?: string | null
          created_at?: string | null
          created_by?: string | null
          deposit_amount?: number | null
          description?: string | null
          drone_footage?: string[] | null
          encumbrances?: string | null
          estate?: string | null
          floor_plans?: string[] | null
          hoa_fees?: number | null
          hotspot?: string | null
          id?: string
          is_featured?: boolean | null
          is_published?: boolean | null
          land_sqm?: number | null
          latitude?: number | null
          listing_start_date?: string | null
          longitude?: number | null
          maintenance_fees?: number | null
          max_rental_months?: number | null
          min_rental_months?: number | null
          moderation_status?: string
          monthly_rent?: number | null
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          ownership_status?: string | null
          parking?: number | null
          parking_type?: string | null
          payment_options?: string[] | null
          photos?: string[] | null
          price_amount?: number
          price_currency?: string
          price_negotiable?: boolean | null
          price_period?: string
          property_type?: string
          region: string
          rejection_reason?: string | null
          roi_percent?: number | null
          special_notes?: string | null
          submitted_at?: string | null
          tax_status?: string | null
          title: string
          tour_3d_url?: string | null
          updated_at?: string | null
          video_tours?: string[] | null
          year_built?: number | null
        }
        Update: {
          address?: string | null
          amenities?: string[] | null
          annual_rent?: number | null
          approved_at?: string | null
          approved_by?: string | null
          bathrooms?: number | null
          bedrooms?: number | null
          built_sqm?: number | null
          city?: string | null
          created_at?: string | null
          created_by?: string | null
          deposit_amount?: number | null
          description?: string | null
          drone_footage?: string[] | null
          encumbrances?: string | null
          estate?: string | null
          floor_plans?: string[] | null
          hoa_fees?: number | null
          hotspot?: string | null
          id?: string
          is_featured?: boolean | null
          is_published?: boolean | null
          land_sqm?: number | null
          latitude?: number | null
          listing_start_date?: string | null
          longitude?: number | null
          maintenance_fees?: number | null
          max_rental_months?: number | null
          min_rental_months?: number | null
          moderation_status?: string
          monthly_rent?: number | null
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          ownership_status?: string | null
          parking?: number | null
          parking_type?: string | null
          payment_options?: string[] | null
          photos?: string[] | null
          price_amount?: number
          price_currency?: string
          price_negotiable?: boolean | null
          price_period?: string
          property_type?: string
          region?: string
          rejection_reason?: string | null
          roi_percent?: number | null
          special_notes?: string | null
          submitted_at?: string | null
          tax_status?: string | null
          title?: string
          tour_3d_url?: string | null
          updated_at?: string | null
          video_tours?: string[] | null
          year_built?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "listings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_settings: {
        Row: {
          created_at: string
          folder_filters: string[]
          id: string
          mailbox_email: string
          notifications_enabled: boolean
          provider: string
          sync_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          folder_filters?: string[]
          id?: string
          mailbox_email: string
          notifications_enabled?: boolean
          provider: string
          sync_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          folder_filters?: string[]
          id?: string
          mailbox_email?: string
          notifications_enabled?: boolean
          provider?: string
          sync_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mail_sync_status: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          last_sync_at: string | null
          mailbox_email: string
          message_count: number
          provider: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          mailbox_email: string
          message_count?: number
          provider: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          mailbox_email?: string
          message_count?: number
          provider?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mail_tokens: {
        Row: {
          access_token_encrypted: string | null
          created_at: string
          expires_at: string | null
          id: string
          mailbox_email: string
          provider: string
          refresh_token_encrypted: string | null
          token_type: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_encrypted?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          mailbox_email: string
          provider: string
          refresh_token_encrypted?: string | null
          token_type?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token_encrypted?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          mailbox_email?: string
          provider?: string
          refresh_token_encrypted?: string | null
          token_type?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mlm_commissions: {
        Row: {
          beneficiary_id: string
          commission_amount: number
          commission_rate: number
          commission_source: string
          created_at: string
          description: string | null
          id: string
          source_order_id: string | null
          source_property_sale_id: string | null
          source_purchase_id: string | null
          sponsor_level: number
          status: string
        }
        ComputedFields: never
        Insert: {
          beneficiary_id: string
          commission_amount: number
          commission_rate: number
          commission_source?: string
          created_at?: string
          description?: string | null
          id?: string
          source_order_id?: string | null
          source_property_sale_id?: string | null
          source_purchase_id?: string | null
          sponsor_level: number
          status?: string
        }
        Update: {
          beneficiary_id?: string
          commission_amount?: number
          commission_rate?: number
          commission_source?: string
          created_at?: string
          description?: string | null
          id?: string
          source_order_id?: string | null
          source_property_sale_id?: string | null
          source_purchase_id?: string | null
          sponsor_level?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "mlm_commissions_beneficiary_id_fkey"
            columns: ["beneficiary_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mlm_commissions_source_order_id_fkey"
            columns: ["source_order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "mlm_commissions_source_order_id_fkey"
            columns: ["source_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mlm_commissions_source_property_sale_id_fkey"
            columns: ["source_property_sale_id"]
            isOneToOne: false
            referencedRelation: "bh_property_sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mlm_commissions_source_purchase_id_fkey"
            columns: ["source_purchase_id"]
            isOneToOne: false
            referencedRelation: "mlm_membership_purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      mlm_membership_purchases: {
        Row: {
          amount: number
          created_at: string
          id: string
          package_code: string
          paystack_reference: string | null
          purchase_type: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          package_code: string
          paystack_reference?: string | null
          purchase_type?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          package_code?: string
          paystack_reference?: string | null
          purchase_type?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mlm_membership_purchases_package_code_fkey"
            columns: ["package_code"]
            isOneToOne: false
            referencedRelation: "mlm_packages"
            referencedColumns: ["package_code"]
          },
          {
            foreignKeyName: "mlm_membership_purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mlm_packages: {
        Row: {
          created_at: string
          description: string
          direct_commission_pct: number
          first_level_sales_commission_pct: number
          indirect_commission_pct: number
          package_code: string
          package_name: string
          price: number
          sales_commission_locked: boolean
          sales_commission_pct: number
          withdrawable: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          direct_commission_pct: number
          first_level_sales_commission_pct?: number
          indirect_commission_pct: number
          package_code: string
          package_name: string
          price: number
          sales_commission_locked?: boolean
          sales_commission_pct: number
          withdrawable?: boolean
        }
        Update: {
          created_at?: string
          description?: string
          direct_commission_pct?: number
          first_level_sales_commission_pct?: number
          indirect_commission_pct?: number
          package_code?: string
          package_name?: string
          price?: number
          sales_commission_locked?: boolean
          sales_commission_pct?: number
          withdrawable?: boolean
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          email: string
          id: string
          is_active: boolean | null
          subscribed_at: string | null
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          is_active?: boolean | null
          subscribed_at?: string | null
        }
        Update: {
          email?: string
          id?: string
          is_active?: boolean | null
          subscribed_at?: string | null
        }
        Relationships: []
      }
      newsletter_subscriptions: {
        Row: {
          email: string
          id: string
          is_active: boolean | null
          subscribed_at: string | null
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          is_active?: boolean | null
          subscribed_at?: string | null
        }
        Update: {
          email?: string
          id?: string
          is_active?: boolean | null
          subscribed_at?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          audience: string
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          message: string | null
          title: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          audience?: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string | null
          title: string
          type: string
          user_id?: string | null
        }
        Update: {
          audience?: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string | null
          title?: string
          type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      order_installments: {
        Row: {
          amount_due: number
          amount_paid: number
          created_at: string
          due_date: string | null
          id: string
          installment_number: number
          order_id: string
          paid_at: string | null
          payment_id: string | null
          payment_reference: string | null
          payment_sequence: number | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_due: number
          amount_paid?: number
          created_at?: string
          due_date?: string | null
          id?: string
          installment_number: number
          order_id: string
          paid_at?: string | null
          payment_id?: string | null
          payment_reference?: string | null
          payment_sequence?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_due?: number
          amount_paid?: number
          created_at?: string
          due_date?: string | null
          id?: string
          installment_number?: number
          order_id?: string
          paid_at?: string | null
          payment_id?: string | null
          payment_reference?: string | null
          payment_sequence?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_installments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_installments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_installments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          amount_paid: number
          balance: number
          bmc_referral_code_id: string | null
          created_at: string
          customer_email: string
          customer_name: string
          id: string
          items: NonNullable<Json>
          payment_reference: string
          payment_status: string
          total_amount: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          balance?: number
          bmc_referral_code_id?: string | null
          created_at?: string
          customer_email: string
          customer_name: string
          id?: string
          items: NonNullable<Json>
          payment_reference: string
          payment_status?: string
          total_amount: number
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_paid?: number
          balance?: number
          bmc_referral_code_id?: string | null
          created_at?: string
          customer_email?: string
          customer_name?: string
          id?: string
          items?: NonNullable<Json>
          payment_reference?: string
          payment_status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_bmc_referral_code_id_fkey"
            columns: ["bmc_referral_code_id"]
            isOneToOne: false
            referencedRelation: "bmc_division_referral_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_otps: {
        Row: {
          created_at: string | null
          email: string
          expires_at: string
          id: string
          otp_code: string
          used: boolean | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          expires_at: string
          id?: string
          otp_code: string
          used?: boolean | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          expires_at?: string
          id?: string
          otp_code?: string
          used?: boolean | null
          user_id?: string | null
        }
        Relationships: []
      }
      payment_gateway_events: {
        Row: {
          amount: number
          created_at: string
          currency: string
          gateway: string
          id: string
          metadata: NonNullable<Json>
          order_id: string | null
          reference: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          gateway: string
          id?: string
          metadata?: NonNullable<Json>
          order_id?: string | null
          reference: string
          status: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          gateway?: string
          id?: string
          metadata?: NonNullable<Json>
          order_id?: string | null
          reference?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_gateway_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_gateway_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_request_audit_log: {
        Row: {
          action: string
          admin_id: string | null
          amount: number | null
          created_at: string
          id: string
          new_status: string
          payment_request_id: string
          previous_status: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id?: string | null
          amount?: number | null
          created_at?: string
          id?: string
          new_status: string
          payment_request_id: string
          previous_status?: string | null
          reason?: string | null
        }
        Update: {
          action?: string
          admin_id?: string | null
          amount?: number | null
          created_at?: string
          id?: string
          new_status?: string
          payment_request_id?: string
          previous_status?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_request_audit_log_payment_request_id_fkey"
            columns: ["payment_request_id"]
            isOneToOne: false
            referencedRelation: "payment_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_requests: {
        Row: {
          admin_notes: string | null
          amount: number
          created_at: string
          description: string | null
          id: string
          order_id: string | null
          processed_at: string | null
          processed_by: string | null
          receipt_path: string | null
          reference: string | null
          related_payment_id: string | null
          status: string
          transfer_date: string | null
          transfer_reference: string | null
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          amount: number
          created_at?: string
          description?: string | null
          id?: string
          order_id?: string | null
          processed_at?: string | null
          processed_by?: string | null
          receipt_path?: string | null
          reference?: string | null
          related_payment_id?: string | null
          status?: string
          transfer_date?: string | null
          transfer_reference?: string | null
          type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_notes?: string | null
          amount?: number
          created_at?: string
          description?: string | null
          id?: string
          order_id?: string | null
          processed_at?: string | null
          processed_by?: string | null
          receipt_path?: string | null
          reference?: string | null
          related_payment_id?: string | null
          status?: string
          transfer_date?: string | null
          transfer_reference?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_requests_related_payment_id_fkey"
            columns: ["related_payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_transactions: {
        Row: {
          amount: number
          channel: string | null
          id: string
          notes: string | null
          payment_date: string
          payment_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          channel?: string | null
          id?: string
          notes?: string | null
          payment_date?: string
          payment_id: string
          user_id: string
        }
        Update: {
          amount?: number
          channel?: string | null
          id?: string
          notes?: string | null
          payment_date?: string
          payment_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_transactions_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_paid: number
          balance: number
          created_at: string
          id: string
          interest_amount: number
          interest_percent: number
          months: number
          plan_type: string
          principal_amount: number
          promo_estate_slug: string | null
          promo_installment_amount: number | null
          property_id: string
          reference: string | null
          status: string
          total_amount: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          balance: number
          created_at?: string
          id?: string
          interest_amount: number
          interest_percent: number
          months: number
          plan_type: string
          principal_amount: number
          promo_estate_slug?: string | null
          promo_installment_amount?: number | null
          property_id: string
          reference?: string | null
          status?: string
          total_amount: number
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_paid?: number
          balance?: number
          created_at?: string
          id?: string
          interest_amount?: number
          interest_percent?: number
          months?: number
          plan_type?: string
          principal_amount?: number
          promo_estate_slug?: string | null
          promo_installment_amount?: number | null
          property_id?: string
          reference?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pending_admin_requests: {
        Row: {
          created_at: string
          email: string
          first_name: string | null
          id: string
          last_name: string | null
          rejection_reason: string | null
          requested_at: string
          requested_role: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          rejection_reason?: string | null
          requested_at?: string
          requested_role?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          rejection_reason?: string | null
          requested_at?: string
          requested_role?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      permissions: {
        Row: {
          category: string
          created_at: string
          description: string | null
          id: string
          key: string
          label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          key: string
          label: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          label?: string
          updated_at?: string
        }
        Relationships: []
      }
      posts: {
        Row: {
          author_id: string
          category: string
          content: string
          created_at: string
          excerpt: string | null
          id: string
          image_path: string | null
          published: boolean
          slug: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          category?: string
          content: string
          created_at?: string
          excerpt?: string | null
          id?: string
          image_path?: string | null
          published?: boolean
          slug?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          category?: string
          content?: string
          created_at?: string
          excerpt?: string | null
          id?: string
          image_path?: string | null
          published?: boolean
          slug?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      profile_household_details: {
        Row: {
          created_at: string
          is_joint_purchase: boolean
          joint_purchaser_email: string | null
          joint_purchaser_name: string | null
          joint_purchaser_phone: string | null
          joint_purchaser_relationship: string | null
          spouse_address: string | null
          spouse_email: string | null
          spouse_name: string | null
          spouse_phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_joint_purchase?: boolean
          joint_purchaser_email?: string | null
          joint_purchaser_name?: string | null
          joint_purchaser_phone?: string | null
          joint_purchaser_relationship?: string | null
          spouse_address?: string | null
          spouse_email?: string | null
          spouse_name?: string | null
          spouse_phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          is_joint_purchase?: boolean
          joint_purchaser_email?: string | null
          joint_purchaser_name?: string | null
          joint_purchaser_phone?: string | null
          joint_purchaser_relationship?: string | null
          spouse_address?: string | null
          spouse_email?: string | null
          spouse_name?: string | null
          spouse_phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_locked: boolean
          account_locked_at: string | null
          account_locked_reason: string | null
          address: string | null
          aml_notes: string | null
          aml_risk_rating: string | null
          banking_details: string | null
          birthday_reminder_sent_year: number | null
          bmc_referred_by_code: string | null
          company_address: string | null
          company_name: string | null
          company_registration_number: string | null
          created_at: string | null
          current_package: string | null
          current_rank: string | null
          current_residence: string | null
          date_of_birth: string | null
          employer_address: string | null
          employer_country: string | null
          employer_name: string | null
          employment_role: string | null
          employment_status: string | null
          financial_crimes_details: string | null
          first_name: string | null
          gender: string | null
          has_financial_crimes_history: boolean
          id: string
          id_country_of_issue: string | null
          id_date_of_issue: string | null
          id_expiry: string | null
          id_issuing_authority: string | null
          id_number: string | null
          id_type: string | null
          incorporation_country: string | null
          incorporation_date: string | null
          is_active: boolean | null
          is_foreigner: boolean | null
          is_organization: boolean
          is_pbo: boolean | null
          is_politically_exposed: boolean
          kyc_docs: Json | null
          kyc_status: string
          languages_spoken: string[] | null
          last_name: string | null
          local_government: string | null
          marital_status: string | null
          monthly_income: number | null
          nationality: string | null
          nature_of_business: string | null
          nature_of_corporate_business: string | null
          next_of_kin_address: string | null
          next_of_kin_email: string | null
          next_of_kin_name: string | null
          next_of_kin_phone: string | null
          next_of_kin_relationship: string | null
          nin_number: string | null
          occupation: string | null
          pbo_referral_code: string | null
          personally_sponsored_count: number | null
          phone_number: string | null
          political_exposure_details: string | null
          profile_completed: boolean | null
          profile_completion_percentage: number | null
          profile_picture_url: string | null
          profile_status: string
          referred_by_code: string | null
          referred_by_id: string | null
          referrer_email: string | null
          referrer_name: string | null
          referrer_phone: string | null
          registration_date: string | null
          registration_expires_at: string | null
          renewal_reminder_sent_at: string | null
          residence_permit: string | null
          sales_status: string | null
          source_of_income: string | null
          spouse_name: string | null
          state_of_origin: string | null
          team_size: number | null
          terms_accepted: boolean | null
          tin_number: string | null
          total_commissions: number | null
          total_personal_volume: number | null
          updated_at: string | null
          visa_status: string | null
          wallet_balance: number | null
        }
        ComputedFields: never
        Insert: {
          account_locked?: boolean
          account_locked_at?: string | null
          account_locked_reason?: string | null
          address?: string | null
          aml_notes?: string | null
          aml_risk_rating?: string | null
          banking_details?: string | null
          birthday_reminder_sent_year?: number | null
          bmc_referred_by_code?: string | null
          company_address?: string | null
          company_name?: string | null
          company_registration_number?: string | null
          created_at?: string | null
          current_package?: string | null
          current_rank?: string | null
          current_residence?: string | null
          date_of_birth?: string | null
          employer_address?: string | null
          employer_country?: string | null
          employer_name?: string | null
          employment_role?: string | null
          employment_status?: string | null
          financial_crimes_details?: string | null
          first_name?: string | null
          gender?: string | null
          has_financial_crimes_history?: boolean
          id: string
          id_country_of_issue?: string | null
          id_date_of_issue?: string | null
          id_expiry?: string | null
          id_issuing_authority?: string | null
          id_number?: string | null
          id_type?: string | null
          incorporation_country?: string | null
          incorporation_date?: string | null
          is_active?: boolean | null
          is_foreigner?: boolean | null
          is_organization?: boolean
          is_pbo?: boolean | null
          is_politically_exposed?: boolean
          kyc_docs?: Json | null
          kyc_status?: string
          languages_spoken?: string[] | null
          last_name?: string | null
          local_government?: string | null
          marital_status?: string | null
          monthly_income?: number | null
          nationality?: string | null
          nature_of_business?: string | null
          nature_of_corporate_business?: string | null
          next_of_kin_address?: string | null
          next_of_kin_email?: string | null
          next_of_kin_name?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relationship?: string | null
          nin_number?: string | null
          occupation?: string | null
          pbo_referral_code?: string | null
          personally_sponsored_count?: number | null
          phone_number?: string | null
          political_exposure_details?: string | null
          profile_completed?: boolean | null
          profile_completion_percentage?: number | null
          profile_picture_url?: string | null
          profile_status?: string
          referred_by_code?: string | null
          referred_by_id?: string | null
          referrer_email?: string | null
          referrer_name?: string | null
          referrer_phone?: string | null
          registration_date?: string | null
          registration_expires_at?: string | null
          renewal_reminder_sent_at?: string | null
          residence_permit?: string | null
          sales_status?: string | null
          source_of_income?: string | null
          spouse_name?: string | null
          state_of_origin?: string | null
          team_size?: number | null
          terms_accepted?: boolean | null
          tin_number?: string | null
          total_commissions?: number | null
          total_personal_volume?: number | null
          updated_at?: string | null
          visa_status?: string | null
          wallet_balance?: number | null
        }
        Update: {
          account_locked?: boolean
          account_locked_at?: string | null
          account_locked_reason?: string | null
          address?: string | null
          aml_notes?: string | null
          aml_risk_rating?: string | null
          banking_details?: string | null
          birthday_reminder_sent_year?: number | null
          bmc_referred_by_code?: string | null
          company_address?: string | null
          company_name?: string | null
          company_registration_number?: string | null
          created_at?: string | null
          current_package?: string | null
          current_rank?: string | null
          current_residence?: string | null
          date_of_birth?: string | null
          employer_address?: string | null
          employer_country?: string | null
          employer_name?: string | null
          employment_role?: string | null
          employment_status?: string | null
          financial_crimes_details?: string | null
          first_name?: string | null
          gender?: string | null
          has_financial_crimes_history?: boolean
          id?: string
          id_country_of_issue?: string | null
          id_date_of_issue?: string | null
          id_expiry?: string | null
          id_issuing_authority?: string | null
          id_number?: string | null
          id_type?: string | null
          incorporation_country?: string | null
          incorporation_date?: string | null
          is_active?: boolean | null
          is_foreigner?: boolean | null
          is_organization?: boolean
          is_pbo?: boolean | null
          is_politically_exposed?: boolean
          kyc_docs?: Json | null
          kyc_status?: string
          languages_spoken?: string[] | null
          last_name?: string | null
          local_government?: string | null
          marital_status?: string | null
          monthly_income?: number | null
          nationality?: string | null
          nature_of_business?: string | null
          nature_of_corporate_business?: string | null
          next_of_kin_address?: string | null
          next_of_kin_email?: string | null
          next_of_kin_name?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relationship?: string | null
          nin_number?: string | null
          occupation?: string | null
          pbo_referral_code?: string | null
          personally_sponsored_count?: number | null
          phone_number?: string | null
          political_exposure_details?: string | null
          profile_completed?: boolean | null
          profile_completion_percentage?: number | null
          profile_picture_url?: string | null
          profile_status?: string
          referred_by_code?: string | null
          referred_by_id?: string | null
          referrer_email?: string | null
          referrer_name?: string | null
          referrer_phone?: string | null
          registration_date?: string | null
          registration_expires_at?: string | null
          renewal_reminder_sent_at?: string | null
          residence_permit?: string | null
          sales_status?: string | null
          source_of_income?: string | null
          spouse_name?: string | null
          state_of_origin?: string | null
          team_size?: number | null
          terms_accepted?: boolean | null
          tin_number?: string | null
          total_commissions?: number | null
          total_personal_volume?: number | null
          updated_at?: string | null
          visa_status?: string | null
          wallet_balance?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_referred_by_id_fkey"
            columns: ["referred_by_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      property_analytics: {
        Row: {
          created_at: string
          event_type: string
          id: string
          metadata: Json | null
          property_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          metadata?: Json | null
          property_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          metadata?: Json | null
          property_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      property_reviews: {
        Row: {
          created_at: string | null
          dislikes: number | null
          id: string
          likes: number | null
          parent_id: string | null
          property_id: string
          property_type: string
          rating: number
          review_text: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          dislikes?: number | null
          id?: string
          likes?: number | null
          parent_id?: string | null
          property_id: string
          property_type?: string
          rating: number
          review_text: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          dislikes?: number | null
          id?: string
          likes?: number | null
          parent_id?: string | null
          property_id?: string
          property_type?: string
          rating?: number
          review_text?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_reviews_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "property_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      property_views: {
        Row: {
          id: string
          ip_hash: string | null
          property_id: string
          property_type: string
          viewed_at: string | null
          viewer_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          ip_hash?: string | null
          property_id: string
          property_type?: string
          viewed_at?: string | null
          viewer_id?: string | null
        }
        Update: {
          id?: string
          ip_hash?: string | null
          property_id?: string
          property_type?: string
          viewed_at?: string | null
          viewer_id?: string | null
        }
        Relationships: []
      }
      review_reactions: {
        Row: {
          created_at: string | null
          estate: string | null
          id: string
          reaction: string
          review_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          estate?: string | null
          id?: string
          reaction: string
          review_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          estate?: string | null
          id?: string
          reaction?: string
          review_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_reactions_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "property_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      role_default_mailboxes: {
        Row: {
          created_at: string
          id: string
          mailbox_email: string
          mailbox_provider: string
          role_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mailbox_email: string
          mailbox_provider?: string
          role_name: string
        }
        Update: {
          created_at?: string
          id?: string
          mailbox_email?: string
          mailbox_provider?: string
          role_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_default_mailboxes_role_name_fkey"
            columns: ["role_name"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["name"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string
          id: string
          is_enabled: boolean | null
          permission_key: string
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_enabled?: boolean | null
          permission_key: string
          role: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_enabled?: boolean | null
          permission_key?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          display_name: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          display_name: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_name?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      saved_searches: {
        Row: {
          created_at: string
          id: string
          label: string
          location: string | null
          max_price: number | null
          min_price: number | null
          property_category: string | null
          type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          location?: string | null
          max_price?: number | null
          min_price?: number | null
          property_category?: string | null
          type?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          location?: string | null
          max_price?: number | null
          min_price?: number | null
          property_category?: string | null
          type?: string | null
          user_id?: string
        }
        Relationships: []
      }
      service_journeys: {
        Row: {
          assigned_to: string | null
          created_at: string
          customer_id: string | null
          estate_id: string | null
          id: string
          lead_id: string | null
          listing_id: string | null
          notes: string | null
          order_id: string | null
          outcome: string | null
          outcome_value: number | null
          priority: string
          service_type: string
          source: string | null
          source_record_id: string | null
          source_record_type: string | null
          status: string
          travel_booking_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          customer_id?: string | null
          estate_id?: string | null
          id?: string
          lead_id?: string | null
          listing_id?: string | null
          notes?: string | null
          order_id?: string | null
          outcome?: string | null
          outcome_value?: number | null
          priority?: string
          service_type: string
          source?: string | null
          source_record_id?: string | null
          source_record_type?: string | null
          status?: string
          travel_booking_id?: string | null
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          customer_id?: string | null
          estate_id?: string | null
          id?: string
          lead_id?: string | null
          listing_id?: string | null
          notes?: string | null
          order_id?: string | null
          outcome?: string | null
          outcome_value?: number | null
          priority?: string
          service_type?: string
          source?: string | null
          source_record_id?: string | null
          source_record_type?: string | null
          status?: string
          travel_booking_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_journeys_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_journeys_estate_id_fkey"
            columns: ["estate_id"]
            isOneToOne: false
            referencedRelation: "estate"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_journeys_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_attachments: {
        Row: {
          conversation_id: string
          created_at: string
          file_name: string
          id: string
          iv: string
          message_id: string
          mime_type: string
          size_bytes: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          file_name: string
          id?: string
          iv: string
          message_id: string
          mime_type: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          file_name?: string
          id?: string
          iv?: string
          message_id?: string
          mime_type?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_attachments_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_chat_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_call_participants: {
        Row: {
          call_id: string
          conversation_id: string
          joined_at: string
          left_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          call_id: string
          conversation_id: string
          joined_at?: string
          left_at?: string | null
          user_id: string
        }
        Update: {
          call_id?: string
          conversation_id?: string
          joined_at?: string
          left_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_call_participants_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_chat_call_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_call_signals: {
        Row: {
          call_id: string
          conversation_id: string
          created_at: string
          expires_at: string
          id: string
          payload: NonNullable<Json>
          recipient_id: string
          sender_id: string
          signal_type: string
        }
        ComputedFields: never
        Insert: {
          call_id: string
          conversation_id: string
          created_at?: string
          expires_at?: string
          id?: string
          payload?: NonNullable<Json>
          recipient_id: string
          sender_id: string
          signal_type: string
        }
        Update: {
          call_id?: string
          conversation_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          payload?: NonNullable<Json>
          recipient_id?: string
          sender_id?: string
          signal_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_call_signals_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_chat_call_signals_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_calls: {
        Row: {
          call_type: string
          conversation_id: string
          created_at: string
          ended_at: string | null
          id: string
          initiated_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          call_type: string
          conversation_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          initiated_by: string
          status?: string
        }
        Update: {
          call_type?: string
          conversation_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          initiated_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_calls_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_conversations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          kind: string
          last_message_at: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          kind?: string
          last_message_at?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          last_message_at?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      staff_chat_device_backups: {
        Row: {
          created_at: string
          device_key_id: string
          encrypted_private_key: string
          public_key_jwk: NonNullable<Json>
          recovery_iv: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_key_id: string
          encrypted_private_key: string
          public_key_jwk: NonNullable<Json>
          recovery_iv: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_key_id?: string
          encrypted_private_key?: string
          public_key_jwk?: NonNullable<Json>
          recovery_iv?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      staff_chat_devices: {
        Row: {
          created_at: string
          device_key_id: string
          device_label: string
          id: string
          last_seen_at: string
          public_key_jwk: NonNullable<Json>
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_key_id: string
          device_label?: string
          id?: string
          last_seen_at?: string
          public_key_jwk: NonNullable<Json>
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          device_key_id?: string
          device_label?: string
          id?: string
          last_seen_at?: string
          public_key_jwk?: NonNullable<Json>
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      staff_chat_key_envelopes: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string
          device_id: string
          iv: string
          key_version: number
          salt: string
          sender_device_id: string
          sender_public_key_jwk: NonNullable<Json>
          wrapped_key: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          created_by: string
          device_id: string
          iv: string
          key_version: number
          salt: string
          sender_device_id: string
          sender_public_key_jwk: NonNullable<Json>
          wrapped_key: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string
          device_id?: string
          iv?: string
          key_version?: number
          salt?: string
          sender_device_id?: string
          sender_public_key_jwk?: NonNullable<Json>
          wrapped_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_key_envelopes_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_chat_key_envelopes_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_chat_key_envelopes_sender_device_id_fkey"
            columns: ["sender_device_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_members: {
        Row: {
          added_by: string
          conversation_id: string
          joined_at: string
          last_read_at: string | null
          removed_at: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by: string
          conversation_id: string
          joined_at?: string
          last_read_at?: string | null
          removed_at?: string | null
          role?: string
          user_id: string
        }
        Update: {
          added_by?: string
          conversation_id?: string
          joined_at?: string
          last_read_at?: string | null
          removed_at?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_messages: {
        Row: {
          ciphertext: string
          conversation_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          iv: string
          key_version: number
          message_type: string
          reply_to_id: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          ciphertext: string
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          iv: string
          key_version: number
          message_type?: string
          reply_to_id?: string | null
          sender_id: string
        }
        Update: {
          ciphertext?: string
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          iv?: string
          key_version?: number
          message_type?: string
          reply_to_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_chat_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_reactions: {
        Row: {
          created_at: string
          emoji: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_read_receipts: {
        Row: {
          message_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          message_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_read_receipts_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_chat_release_control: {
        Row: {
          secure_workspace_verified: boolean
          singleton: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          secure_workspace_verified?: boolean
          singleton?: boolean
          updated_at?: string
        }
        Update: {
          secure_workspace_verified?: boolean
          singleton?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      staff_chat_typing: {
        Row: {
          conversation_id: string
          is_typing: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          is_typing?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          is_typing?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_chat_typing_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "staff_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      support_live_conversations: {
        Row: {
          assigned_to: string | null
          created_at: string
          id: string
          requester_id: string
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          id?: string
          requester_id: string
          status?: string
          subject?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          id?: string
          requester_id?: string
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      support_live_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_live_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "support_live_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_messages: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          is_internal: boolean
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          is_internal?: boolean
          ticket_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          is_internal?: boolean
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          category: string
          created_at: string
          description: string
          id: string
          priority: string
          requester_id: string
          resolution_note: string | null
          resolved_at: string | null
          status: string
          subject: string
          ticket_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          category: string
          created_at?: string
          description: string
          id?: string
          priority?: string
          requester_id: string
          resolution_note?: string | null
          resolved_at?: string | null
          status?: string
          subject: string
          ticket_number?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          description?: string
          id?: string
          priority?: string
          requester_id?: string
          resolution_note?: string | null
          resolved_at?: string | null
          status?: string
          subject?: string
          ticket_number?: string
          updated_at?: string
        }
        Relationships: []
      }
      training_attendance: {
        Row: {
          attendance_date: string | null
          attended: boolean | null
          certificate_issued: boolean | null
          certificate_issued_at: string | null
          completed: boolean | null
          created_at: string | null
          event_id: string | null
          id: string
          registration_id: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attendance_date?: string | null
          attended?: boolean | null
          certificate_issued?: boolean | null
          certificate_issued_at?: string | null
          completed?: boolean | null
          created_at?: string | null
          event_id?: string | null
          id?: string
          registration_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          attendance_date?: string | null
          attended?: boolean | null
          certificate_issued?: boolean | null
          certificate_issued_at?: string | null
          completed?: boolean | null
          created_at?: string | null
          event_id?: string | null
          id?: string
          registration_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_attendance_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "training_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_attendance_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "training_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      training_events: {
        Row: {
          capacity: string
          category: string
          created_at: string | null
          date: string
          description: string | null
          featured: boolean | null
          id: string
          image: string | null
          location: string
          time: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          capacity: string
          category?: string
          created_at?: string | null
          date: string
          description?: string | null
          featured?: boolean | null
          id?: string
          image?: string | null
          location: string
          time: string
          title: string
          updated_at?: string | null
        }
        Update: {
          capacity?: string
          category?: string
          created_at?: string | null
          date?: string
          description?: string | null
          featured?: boolean | null
          id?: string
          image?: string | null
          location?: string
          time?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      training_registrations: {
        Row: {
          address: string | null
          country: string | null
          email: string
          event_date: string | null
          event_title: string | null
          gender: string | null
          id: string
          invite_another: boolean | null
          invitee_name: string | null
          invitee_phone: string | null
          is_pbo: string | null
          local_government: string | null
          name: string
          need_reminder: boolean | null
          phone: string
          referrer_email: string | null
          referrer_name: string | null
          referrer_phone: string | null
          registered_at: string | null
          state: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          country?: string | null
          email: string
          event_date?: string | null
          event_title?: string | null
          gender?: string | null
          id?: string
          invite_another?: boolean | null
          invitee_name?: string | null
          invitee_phone?: string | null
          is_pbo?: string | null
          local_government?: string | null
          name: string
          need_reminder?: boolean | null
          phone: string
          referrer_email?: string | null
          referrer_name?: string | null
          referrer_phone?: string | null
          registered_at?: string | null
          state?: string | null
        }
        Update: {
          address?: string | null
          country?: string | null
          email?: string
          event_date?: string | null
          event_title?: string | null
          gender?: string | null
          id?: string
          invite_another?: boolean | null
          invitee_name?: string | null
          invitee_phone?: string | null
          is_pbo?: string | null
          local_government?: string | null
          name?: string
          need_reminder?: boolean | null
          phone?: string
          referrer_email?: string | null
          referrer_name?: string | null
          referrer_phone?: string | null
          registered_at?: string | null
          state?: string | null
        }
        Relationships: []
      }
      transaction_document_auto_send_claims: {
        Row: {
          attempts: number
          last_error: string | null
          order_id: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          last_error?: string | null
          order_id: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          last_error?: string | null
          order_id?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_document_auto_send_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "transaction_document_auto_send_claims_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_document_automation_controls: {
        Row: {
          document_type: string
          enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          document_type: string
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          document_type?: string
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      transaction_document_templates: {
        Row: {
          body_html_template: string
          created_at: string
          document_type: string
          enabled: boolean
          id: string
          name: string
          subject_template: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body_html_template: string
          created_at?: string
          document_type: string
          enabled?: boolean
          id?: string
          name: string
          subject_template: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body_html_template?: string
          created_at?: string
          document_type?: string
          enabled?: boolean
          id?: string
          name?: string
          subject_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      transaction_documents: {
        Row: {
          created_at: string
          document_type: string
          file_name: string
          id: string
          order_id: string
          provider_message_id: string | null
          sent_at: string
          sent_by: string | null
          status: string
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_type: string
          file_name: string
          id?: string
          order_id: string
          provider_message_id?: string | null
          sent_at?: string
          sent_by?: string | null
          status?: string
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          document_type?: string
          file_name?: string
          id?: string
          order_id?: string
          provider_message_id?: string | null
          sent_at?: string
          sent_by?: string | null
          status?: string
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_documents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "my_properties"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "transaction_documents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_bookings: {
        Row: {
          assigned_to: string | null
          bmc_referral_code_id: string | null
          confirmation_token: string | null
          created_at: string
          crm_lead_id: string | null
          customer_id: string | null
          departure_date: string
          destination: string | null
          email: string
          id: string
          name: string
          notes: string | null
          package: string
          phone: string
          return_date: string
          service_journey_id: string | null
          status: string
          status_note: string | null
          travelers: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          bmc_referral_code_id?: string | null
          confirmation_token?: string | null
          created_at?: string
          crm_lead_id?: string | null
          customer_id?: string | null
          departure_date: string
          destination?: string | null
          email: string
          id?: string
          name: string
          notes?: string | null
          package: string
          phone: string
          return_date: string
          service_journey_id?: string | null
          status?: string
          status_note?: string | null
          travelers: number
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          bmc_referral_code_id?: string | null
          confirmation_token?: string | null
          created_at?: string
          crm_lead_id?: string | null
          customer_id?: string | null
          departure_date?: string
          destination?: string | null
          email?: string
          id?: string
          name?: string
          notes?: string | null
          package?: string
          phone?: string
          return_date?: string
          service_journey_id?: string | null
          status?: string
          status_note?: string | null
          travelers?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_bookings_bmc_referral_code_id_fkey"
            columns: ["bmc_referral_code_id"]
            isOneToOne: false
            referencedRelation: "bmc_division_referral_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_bookings_crm_lead_id_fkey"
            columns: ["crm_lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_bookings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_bookings_service_journey_id_fkey"
            columns: ["service_journey_id"]
            isOneToOne: false
            referencedRelation: "service_journeys"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_enquiry_rate_limits: {
        Row: {
          client_key: string
          request_count: number
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          client_key: string
          request_count?: number
          updated_at?: string
          window_started_at: string
        }
        Update: {
          client_key?: string
          request_count?: number
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      travel_package_blackouts: {
        Row: {
          created_at: string
          end_date: string
          id: string
          package: string
          reason: string | null
          start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          package: string
          reason?: string | null
          start_date: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          package?: string
          reason?: string | null
          start_date?: string
        }
        Relationships: []
      }
      user_notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          message: string
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message: string
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          created_at: string | null
          email: string | null
          id: string
          role: string | null
          updated_at: string | null
          user_roles: string[] | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email?: string | null
          id: string
          role?: string | null
          updated_at?: string | null
          user_roles?: string[] | null
        }
        Update: {
          created_at?: string | null
          email?: string | null
          id?: string
          role?: string | null
          updated_at?: string | null
          user_roles?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "users_profile_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      welcome_email_deliveries: {
        Row: {
          created_at: string
          dispatch_token: string | null
          email: string
          error_message: string | null
          id: string
          resend_id: string | null
          sent_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dispatch_token?: string | null
          email: string
          error_message?: string | null
          id?: string
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dispatch_token?: string | null
          email?: string
          error_message?: string | null
          id?: string
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      withdrawal_requests: {
        Row: {
          account_name: string
          account_number: string
          admin_notes: string | null
          amount: number
          bank_name: string
          created_at: string
          id: string
          processed_at: string | null
          processed_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_number: string
          admin_notes?: string | null
          amount: number
          bank_name: string
          created_at?: string
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_name?: string
          account_number?: string
          admin_notes?: string | null
          amount?: number
          bank_name?: string
          created_at?: string
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      my_properties: {
        Row: {
          amount_paid: number | null
          balance: number | null
          created_at: string | null
          customer_email: string | null
          documentation_amount_paid: number | null
          documentation_name: string | null
          documentation_payment_reference: string | null
          documentation_payment_status: string | null
          documentation_price: number | null
          documentation_type_id: string | null
          item_property_id: string | null
          order_id: string | null
          payment_status: string | null
          plot_id: string | null
          property_name: string | null
          property_type: string | null
          quantity: number | null
          total_amount: number | null
          unit_price: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      pbo_referral_leaderboard: {
        Row: {
          current_package: string | null
          current_rank: string | null
          downline_count: number | null
          first_name: string | null
          last_initial: string | null
          pbo_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      admin_approve_admin_request: {
        Args: {
          _decision: string
          _rejection_reason?: string
          _request_id: string
        }
        Returns: {
          created_at: string
          email: string
          first_name: string | null
          id: string
          last_name: string | null
          rejection_reason: string | null
          requested_at: string
          requested_role: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "pending_admin_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_list_estate_fee_orders: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_paid: number
          customer_email: string
          customer_name: string
          estate_id: string
          estate_name: string
          order_created_at: string
          order_id: string
          payment_status: string
          property_summary: string
          plot_count: number | null
          total_amount: number
          user_id: string
        }[]
      }
      admin_create_estate_fee_obligation: {
        Args: { _amount: number; _due_date?: string | null; _fee_id: string; _notes?: string | null; _order_id: string }
        Returns: Json
      }
      admin_record_estate_fee_payment: {
        Args: { _amount: number; _method: string; _notes?: string | null; _obligation_id: string; _payment_date: string; _reference: string }
        Returns: Json
      }
      admin_decide_estate_fee_payment: {
        Args: { _decision: string; _notes?: string | null; _payment_id: string }
        Returns: Json
      }
      admin_approve_payment_request: {
        Args: { _decision: string; _notes?: string; _request_id: string }
        Returns: Json
      }
      admin_approve_withdrawal: {
        Args: { _decision: string; _notes?: string; _request_id: string }
        Returns: {
          account_name: string
          account_number: string
          admin_notes: string | null
          amount: number
          bank_name: string
          created_at: string
          id: string
          processed_at: string | null
          processed_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "withdrawal_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_get_estate_subscribers: {
        Args: { _estate_code?: string; _search?: string }
        Returns: {
          amount_paid: number
          client_email: string
          client_id: string
          estate_code: string
          estate_name: string
          order_id: string
          order_payment_status: string
          order_total: number
          outstanding_balance: number
          payment_plan: string
          payment_reference: string
          pbo_referral_code: string
          phone_number: string
          plot_count: number
          subscribed_at: string
          subscriber_name: string
          subscription_amount: number
          subscription_number: string
          subscription_status: string
        }[]
      }
      admin_get_subscriber_history: {
        Args: { _order_id: string }
        Returns: {
          amount: number
          description: string
          documentation_name: string
          installment_amount_due: number
          installment_amount_paid: number
          installment_number: number
          installment_status: string
          payment_date: string
          payment_id: string
          payment_type: string
          reference: string
          status: string
        }[]
      }
      admin_has_permission: {
        Args: { _permission: string; _user_id?: string }
        Returns: boolean
      }
      admin_list_bmc_division_applications: {
        Args: Record<PropertyKey, never>
        Returns: {
          agreement_accepted_at: string
          agreement_version: string
          application_id: string
          application_status: string
          division: string
          email: string
          first_name: string
          last_name: string
          phone_number: string
          privacy_notice_acknowledged: boolean
          referral_code: string
          requested_at: string
          review_note: string
          reviewed_at: string
          user_id: string
        }[]
      }
      admin_list_bmc_division_audit: {
        Args: { _application_id: string }
        Returns: {
          actor_user_id: string
          audit_id: string
          created_at: string
          event_type: string
          new_status: string
          previous_status: string
          review_note: string
        }[]
      }
      admin_list_bmc_division_commissions: {
        Args: { _division?: string }
        Returns: {
          commission_amount: number
          commission_id: string
          commission_rate: number
          created_at: string
          division: string
          gross_customer_payment: number
          paid_at: string
          payment_reference: string
          payout_reference: string
          referrer_name: string
          referrer_user_id: string
          source_type: string
          status: string
        }[]
      }
      admin_list_bmc_division_commissions_with_payouts: {
        Args: { _division?: string }
        Returns: {
          admin_fee_approval_reference: string
          administrative_fee_amount: number
          commission_amount: number
          commission_id: string
          commission_rate: number
          created_at: string
          deduction_note: string
          disclosed_at: string
          division: string
          gross_customer_payment: number
          net_payable_amount: number
          paid_at: string
          payment_reference: string
          payout_reference: string
          referrer_name: string
          referrer_user_id: string
          source_type: string
          status: string
          withholding_tax_amount: number
        }[]
      }
      admin_list_bmc_identity_kyc: {
        Args: Record<PropertyKey, never>
        Returns: {
          documents: Json
          email: string
          identity_data: Json
          kyc_id: string
          review_note: string
          reviewed_at: string
          reviewed_by: string
          status: string
          submitted_at: string
          user_id: string
        }[]
      }
      admin_mark_bmc_commission_paid: {
        Args: { _commission_id: string; _payout_reference: string }
        Returns: boolean
      }
      admin_record_bmc_commission_payout: {
        Args: {
          _admin_fee_approval_reference: string
          _administrative_fee_amount: number
          _commission_id: string
          _deduction_note: string
          _disclosed_to_partner: boolean
          _payout_reference: string
          _withholding_tax_amount: number
        }
        Returns: number
      }
      admin_record_bmc_travel_payment: {
        Args: {
          _booking_id: string
          _gross_customer_payment: number
          _payment_reference: string
        }
        Returns: string
      }
      admin_release_estate_plot: {
        Args: { _estate_plot_id: string; _reason: string }
        Returns: undefined
      }
      admin_reverse_bmc_division_commission: {
        Args: { _commission_id: string; _reason: string }
        Returns: boolean
      }
      admin_reverse_bmc_travel_payment: {
        Args: { _payment_id: string; _reason: string }
        Returns: boolean
      }
      admin_review_bmc_division_application: {
        Args: {
          _application_id: string
          _decision: string
          _review_note?: string
        }
        Returns: {
          application_status: string
          created_at: string
          division: string
          id: string
          requested_at: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "bmc_partner_divisions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_review_bmc_identity_kyc: {
        Args: { _decision: string; _kyc_id: string; _reason?: string }
        Returns: string
      }
      admin_set_user_role: {
        Args: { _role: string; _target_user_id: string }
        Returns: undefined
      }
      admin_update_withdrawal_status: {
        Args: { p_admin_notes?: string; p_request_id: string; p_status: string }
        Returns: {
          account_name: string
          account_number: string
          admin_notes: string | null
          amount: number
          bank_name: string
          created_at: string
          id: string
          processed_at: string | null
          processed_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "withdrawal_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      allocate_land_payment: {
        Args: { _amount: number; _order_id: string }
        Returns: Json
      }
      apply_flexible_installment_payment: {
        Args: { _amount: number; _order_id: string; _payment_id?: string }
        Returns: number
      }
      attach_my_bmc_referral_code: { Args: { _code: string }; Returns: Json }
      audit_bhrealtor_financials: {
        Args: { p_user_id?: string }
        Returns: {
          current_package: string
          expected_wallet: number
          is_reconciled: boolean
          ledger_available: number
          ledger_locked: number
          ledger_total_commissions: number
          ledger_withdrawn: number
          reserved_withdrawals: number
          total_commissions_variance: number
          user_id: string
          wallet_balance: number
          wallet_variance: number
        }[]
      }
      auto_assign_unassigned_crm_leads: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      bhrealtor_has_completed_membership: {
        Args: { _user_id: string }
        Returns: boolean
      }
      bhrealtor_package_can_withdraw: {
        Args: { p_package: string }
        Returns: boolean
      }
      bhrealtor_package_rank: { Args: { p_package: string }; Returns: number }
      build_order_installment_schedule: {
        Args: {
          _months: number
          _order_id: string
          _start_date?: string
          _total_amount: number
        }
        Returns: undefined
      }
      calculate_profile_completion: {
        Args: { p_profile_id: string }
        Returns: number
      }
      can_approve_admin_request: {
        Args: { _user_id?: string }
        Returns: boolean
      }
      can_approve_financial_requests: {
        Args: { _user_id?: string }
        Returns: boolean
      }
      can_manage_admin_module: { Args: { _user_id?: string }; Returns: boolean }
      can_manage_admin_structure: {
        Args: { _user_id?: string }
        Returns: boolean
      }
      can_manage_bhrealtor_financials: {
        Args: { p_user_id?: string }
        Returns: boolean
      }
      can_manage_bhrealtor_funnel: {
        Args: { _user_id?: string }
        Returns: boolean
      }
      can_manage_departments: { Args: { _user_id?: string }; Returns: boolean }
      can_manage_mailboxes: { Args: { _user_id?: string }; Returns: boolean }
      can_manage_user_accounts: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      capture_property_inquiry: {
        Args: {
          _action_type: string
          _authenticated_user_id?: string
          _email?: string
          _listing_id: string
          _name?: string
          _phone?: string
        }
        Returns: string
      }
      claim_gmail_auto_ack_event: {
        Args: { _gmail_message_id: string; _mailbox_id: string }
        Returns: string
      }
      cleanup_old_login_attempts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      clear_failed_logins: { Args: { clear_email: string }; Returns: undefined }
      consume_leo_public_rate_limit: {
        Args: { p_limit: number; p_rate_key: string; p_window_seconds: number }
        Returns: boolean
      }
      consume_travel_enquiry_rate_limit: {
        Args: {
          _client_key: string
          _max_requests?: number
          _window_seconds?: number
        }
        Returns: boolean
      }
      count_users: { Args: Record<PropertyKey, never>; Returns: number }
      create_authoritative_property_order_snapshot: {
        Args: {
          _listing_id: string
          _order_id: string
          _payment_plan?: string
          _quantity?: number
        }
        Returns: {
          amount_paid: number
          balance: number
          bmc_referral_code_id: string | null
          created_at: string
          customer_email: string
          customer_name: string
          id: string
          items: NonNullable<Json>
          payment_reference: string
          payment_status: string
          total_amount: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_documentation_payment_request: {
        Args: { _order_id: string }
        Returns: Json
      }
      create_estate_subscription: {
        Args: {
          _amount: number
          _estate_code: string
          _estate_id: string
          _estate_key: string
          _estate_name: string
          _order_id: string
          _payment_plan: string
          _payment_request_id: string
          _status?: string
          _user_id: string
        }
        Returns: {
          amount: number
          created_at: string
          estate_code: string
          estate_id: string | null
          estate_name: string
          id: string
          order_id: string | null
          payment_plan: string | null
          payment_request_id: string | null
          subscribed_at: string
          subscription_number: string
          subscription_status: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "estate_subscriptions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_user_profile: { Args: { user_id: number }; Returns: undefined }
      email_preference_enabled: {
        Args: { p_category: string; p_user_id: string }
        Returns: boolean
      }
      ensure_bmc_identity_referral_code: {
        Args: { _user_id: string }
        Returns: string
      }
      estate_code_from_name: { Args: { _name: string }; Returns: string }
      generate_order_installment_schedule: {
        Args: { _order_id: string }
        Returns: number
      }
      generate_order_installments: {
        Args: { _months: number; _order_id: string; _start_date?: string }
        Returns: undefined
      }
      get_admin_email_share_targets: {
        Args: { _email_id: string }
        Returns: {
          display_name: string
          email: string
          user_id: string
        }[]
      }
      get_admin_payment_request_details: {
        Args: { _request_id: string }
        Returns: Json
      }
      get_available_mailboxes: {
        Args: { _user_id: string }
        Returns: {
          is_connected: boolean
          mailbox_email: string
          mailbox_provider: string
        }[]
      }
      get_bhrealtor_admin_analytics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_crm_admin_assignees: {
        Args: Record<PropertyKey, never>
        Returns: {
          first_name: string
          last_name: string
          user_id: string
        }[]
      }
      get_crm_lead_page: {
        Args: {
          p_assignee?: string
          p_overdue_only?: boolean
          p_page?: number
          p_page_size?: number
          p_priority?: string
          p_search?: string
          p_sort_by?: string
          p_sort_direction?: string
          p_source?: string
          p_status?: string
          p_unassigned?: boolean
        }
        Returns: Json
      }
      get_crm_staff_performance: {
        Args: { p_month_end: string; p_month_start: string }
        Returns: {
          completed_follow_ups: number
          first_name: string
          last_name: string
          lost_leads: number
          new_leads: number
          pending_follow_ups: number
          user_id: string
          won_leads: number
          won_value: number
        }[]
      }
      get_documentation_payment_checkout: {
        Args: { _payment_id: string }
        Returns: Json
      }
      get_downline_ids: {
        Args: { root_id: string }
        Returns: {
          id: string
        }[]
      }
      get_email_assignment_staff: {
        Args: { _mailbox_email: string; _provider: string }
        Returns: {
          first_name: string
          last_name: string
          user_id: string
        }[]
      }
      get_email_message_assignment_history: {
        Args: { _assignment_id: string }
        Returns: {
          action: string
          assignment_id: string
          changed_at: string
          changed_by: string
          changed_by_name: string
          id: string
          mailbox_email: string
          message_id: string
          message_source: string
          new_assignee: string
          new_assignee_name: string
          new_status: string
          previous_assignee: string
          previous_assignee_name: string
          previous_status: string
        }[]
      }
      get_email_message_assignments: {
        Args: { _mailbox_email: string }
        Returns: {
          assigned_at: string
          assigned_by: string
          assigned_by_name: string
          assigned_to: string
          assigned_to_name: string
          id: string
          mailbox_email: string
          message_id: string
          message_source: string
          status: string
          updated_at: string
        }[]
      }
      get_manageable_admin_accounts: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          role_name: string
          user_id: string
        }[]
      }
      get_my_bhrealtor_commission_history: {
        Args: { _limit?: number }
        Returns: Json
      }
      get_my_bhrealtor_dashboard: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_bhrealtor_network_tree: {
        Args: { _limit?: number }
        Returns: Json
      }
      get_my_bhrealtor_sales: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_paid: number
          balance: number
          client_first_name: string
          estate_name: string
          payment_status: string
          plot_id: string
          plots_bought: number
          sale_date: string
          sale_id: string
        }[]
      }
      get_my_bhrealtor_withdrawals: { Args: { _limit?: number }; Returns: Json }
      get_my_bmc_client_referral: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_bmc_division_commission_details: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_fee_approval_reference: string
          administrative_fee_amount: number
          commission_amount: number
          commission_id: string
          commission_rate: number
          created_at: string
          deduction_note: string
          disclosed_at: string
          disclosure_confirmed: boolean
          division: string
          gross_customer_payment: number
          net_payable_amount: number
          paid_at: string
          payment_reference: string
          payout_reference: string
          source_type: string
          status: string
          withholding_tax_amount: number
        }[]
      }
      get_my_bmc_division_commissions: {
        Args: Record<PropertyKey, never>
        Returns: {
          commission_amount: number
          commission_id: string
          commission_rate: number
          created_at: string
          division: string
          gross_customer_payment: number
          paid_at: string
          payment_reference: string
          payout_reference: string
          source_type: string
          status: string
        }[]
      }
      get_my_bmc_division_referral_codes: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          division: string
          referral_code: string
        }[]
      }
      get_my_bmc_identity_kyc_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          review_note: string
          reviewed_at: string
          status: string
          submitted_at: string
        }[]
      }
      get_my_bmc_network: {
        Args: Record<PropertyKey, never>
        Returns: {
          bmc_user_id: string
          division_statuses: Json
          divisions: string[]
          first_name: string
          joined_at: string
          last_name: string
          network_level: number
          referrer_user_id: string
        }[]
      }
      get_my_property_installments: {
        Args: { _order_id: string }
        Returns: {
          amount_paid: number
          balance: number
          due_date: string
          id: string
          installment_number: number
          scheduled_amount: number
          status: string
        }[]
      }
      get_my_property_payment_timeline: {
        Args: { _order_id: string }
        Returns: {
          amount: number
          balance_after: number
          event_at: string
          event_id: string
          event_label: string
          event_type: string
          reference: string
          status: string
        }[]
      }
      get_order_installment_balance: {
        Args: { _order_id: string }
        Returns: {
          balance: number
          next_due_date: string
          next_installment_id: string
          order_id: string
          total_amount: number
          total_paid: number
        }[]
      }
      get_pbo_referral_leaderboard: {
        Args: Record<PropertyKey, never>
        Returns: {
          current_package: string
          current_rank: string
          downline_count: number
          first_name: string
          last_initial: string
          pbo_id: string
        }[]
      }
      get_user_profile:
        | { Args: Record<PropertyKey, never>; Returns: undefined }
        | {
            Args: { p_user_id: string }
            Returns: {
              profile: Json
            }[]
          }
        | {
            Args: { user_id: number }
            Returns: {
              email: string
              first_name: string
              id: number
              last_name: string
            }[]
          }
      get_withdrawal_funnel_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          request_count: number
          status: string
          total_amount: number
        }[]
      }
      has_role: { Args: { _role: string; _user_id: string }; Returns: boolean }
      is_account_locked: {
        Args: {
          check_email: string
          lockout_minutes?: number
          max_attempts?: number
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id?: string }; Returns: boolean }
      is_crm_operator: { Args: { _user_id: string }; Returns: boolean }
      is_global_admin: { Args: { _user_id?: string }; Returns: boolean }
      is_hr_manager: { Args: { _user_id?: string }; Returns: boolean }
      is_it_support_admin: { Args: { _user_id: string }; Returns: boolean }
      is_live_chat_support_agent: {
        Args: { _user_id: string }
        Returns: boolean
      }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_valid_gmail_sync_cron_token: {
        Args: { p_token: string }
        Returns: boolean
      }
      list_all_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          first_name: string
          id: number
          last_name: string
        }[]
      }
      list_privileged_mailbox_managers: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          id: string
          legacy_role: string
          rbac_roles: string[]
        }[]
      }
      lookup_bhrealtor_referral: {
        Args: { _code: string }
        Returns: {
          first_name: string
          last_initial: string
          package: string
          realtor_id: string
        }[]
      }
      next_estate_subscription_number: {
        Args: {
          _estate_code: string
          _estate_key: string
          _estate_name: string
        }
        Returns: string
      }
      queue_crm_lead_assignment_digests: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      rebuild_order_installments: {
        Args: { _order_id: string }
        Returns: undefined
      }
      record_failed_login: {
        Args: { attempt_email: string; attempt_ip?: string }
        Returns: undefined
      }
      record_order_installment_payment: {
        Args: {
          _amount: number
          _order_id: string
          _payment_id?: string
          _reference: string
        }
        Returns: {
          amount_due: number
          amount_paid: number
          created_at: string
          due_date: string | null
          id: string
          installment_number: number
          order_id: string
          paid_at: string | null
          payment_id: string | null
          payment_reference: string | null
          payment_sequence: number | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "order_installments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      refresh_bhrealtor_network_counters: {
        Args: { p_root_id: string }
        Returns: undefined
      }
      request_bmc_division_application: {
        Args: {
          _acknowledge_bmc_privacy: boolean
          _agree_to_bmc_terms: boolean
          _division: string
          _marketing_consent?: boolean
        }
        Returns: string
      }
      resolve_payment_order: {
        Args: { _payment_request_id: string }
        Returns: {
          amount_paid: number
          balance: number
          bmc_referral_code_id: string | null
          created_at: string
          customer_email: string
          customer_name: string
          id: string
          items: NonNullable<Json>
          payment_reference: string
          payment_status: string
          total_amount: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      search_estate_subscribers: {
        Args: { _estate_code?: string; _search?: string; _status?: string }
        Returns: {
          amount: number
          created_at: string
          estate_code: string
          estate_id: string | null
          estate_name: string
          id: string
          order_id: string | null
          payment_plan: string | null
          payment_request_id: string | null
          subscribed_at: string
          subscription_number: string
          subscription_status: string
          updated_at: string
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "estate_subscriptions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_leo_knowledge: {
        Args: {
          p_allowed_audiences?: string[]
          p_limit?: number
          p_query: string
          p_role?: string
        }
        Returns: {
          audience: string
          content: string
          document_id: string
          heading: string
          id: string
          rank: number
          source_url: string
          title: string
          topics: string[]
        }[]
      }
      search_leo_knowledge_v2: {
        Args: {
          p_allowed_audiences?: string[]
          p_limit?: number
          p_query: string
          p_roles?: string[]
        }
        Returns: {
          audience: string
          content: string
          document_id: string
          heading: string
          id: string
          rank: number
          source_url: string
          title: string
          topics: string[]
        }[]
      }
      set_admin_email_shares: {
        Args: { _email_id: string; _shared_user_ids: string[] }
        Returns: number
      }
      set_email_message_assignment: {
        Args: {
          _assignee: string
          _mailbox_email: string
          _message_id: string
          _message_source: string
          _provider: string
          _status?: string
        }
        Returns: {
          assigned_at: string
          assigned_by: string
          assigned_to: string | null
          id: string
          mailbox_email: string
          message_id: string
          message_source: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "email_message_assignments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      staff_chat_create_conversation: {
        Args: { _kind: string; _title?: string }
        Returns: {
          created_at: string
          created_by: string
          id: string
          kind: string
          last_message_at: string
          title: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "staff_chat_conversations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      staff_chat_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          first_name: string
          last_name: string
          profile_picture_url: string
          role_name: string
          user_id: string
        }[]
      }
      staff_chat_release_status: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      submit_bank_transfer_request: {
        Args: {
          _amount: number
          _order_id: string
          _receipt_path: string
          _transfer_date: string
          _transfer_reference: string
          _user_id: string
        }
        Returns: Json
      }
      submit_my_bmc_identity_kyc: {
        Args: { _documents: Json; _identity_data: Json }
        Returns: string
      }
      submit_withdrawal_request: {
        Args: {
          p_account_name: string
          p_account_number: string
          p_amount: number
          p_bank_name: string
          p_user_id: string
        }
        Returns: {
          account_name: string
          account_number: string
          admin_notes: string | null
          amount: number
          bank_name: string
          created_at: string
          id: string
          processed_at: string | null
          processed_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "withdrawal_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      sync_business_user_role: { Args: { _user_id: string }; Returns: string }
      update_bhrealtor_package_price: {
        Args: { p_package_code: string; p_price: number }
        Returns: {
          created_at: string
          description: string
          direct_commission_pct: number
          first_level_sales_commission_pct: number
          indirect_commission_pct: number
          package_code: string
          package_name: string
          price: number
          sales_commission_locked: boolean
          sales_commission_pct: number
          withdrawable: boolean
        }
        SetofOptions: {
          from: "*"
          to: "mlm_packages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_email_message_assignment_status: {
        Args: { _assignment_id: string; _status: string }
        Returns: {
          assigned_at: string
          assigned_by: string
          assigned_to: string | null
          id: string
          mailbox_email: string
          message_id: string
          message_source: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "email_message_assignments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_user_profile: {
        Args: { first_name: string; last_name: string; user_id: number }
        Returns: undefined
      }
      user_has_permission: {
        Args: { _permission_key: string; _user_id: string }
        Returns: boolean
      }
      user_mailbox_access: {
        Args: { _mailbox_email: string; _provider?: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "staff" | "pbo" | "client"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "staff", "pbo", "client"],
    },
  },
} as const
