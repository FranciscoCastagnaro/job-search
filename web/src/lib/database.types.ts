export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      agent_log: {
        Row: {
          agent: Database["public"]["Enums"]["run_kind"]
          created_at: string
          id: number
          job_id: number | null
          kind: Database["public"]["Enums"]["log_kind"]
          run_id: number
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent: Database["public"]["Enums"]["run_kind"]
          created_at?: string
          id?: never
          job_id?: number | null
          kind: Database["public"]["Enums"]["log_kind"]
          run_id: number
          text: string
          user_id: string
        }
        Update: {
          agent?: Database["public"]["Enums"]["run_kind"]
          created_at?: string
          id?: never
          job_id?: number | null
          kind?: Database["public"]["Enums"]["log_kind"]
          run_id?: number
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_log_job_id_fkey"
            columns: ["job_id"]
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_log_job_id_fkey"
            columns: ["job_id"]
            referencedRelation: "my_jobs"
            referencedColumns: ["job_id"]
          },
          {
            foreignKeyName: "agent_log_run_id_fkey"
            columns: ["run_id"]
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_runs: {
        Row: {
          activity: string
          error_count: number
          finished_at: string | null
          id: number
          jobs_evaluated: number
          jobs_found: number
          jobs_to_evaluate: number
          kind: Database["public"]["Enums"]["run_kind"]
          log: NonNullable<Json>
          model: string
          spending_limit: number
          spent: number
          started_at: string
          status: Database["public"]["Enums"]["run_status"]
          stop_requested: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity?: string
          error_count?: number
          finished_at?: string | null
          id?: never
          jobs_evaluated?: number
          jobs_found?: number
          jobs_to_evaluate?: number
          kind: Database["public"]["Enums"]["run_kind"]
          log?: NonNullable<Json>
          model: string
          spending_limit: number
          spent?: number
          started_at?: string
          status?: Database["public"]["Enums"]["run_status"]
          stop_requested?: boolean
          user_id: string
        }
        Update: {
          activity?: string
          error_count?: number
          finished_at?: string | null
          id?: never
          jobs_evaluated?: number
          jobs_found?: number
          jobs_to_evaluate?: number
          kind?: Database["public"]["Enums"]["run_kind"]
          log?: NonNullable<Json>
          model?: string
          spending_limit?: number
          spent?: number
          started_at?: string
          status?: Database["public"]["Enums"]["run_status"]
          stop_requested?: boolean
          user_id?: string
        }
        Relationships: []
      }
      applications: {
        Row: {
          applied_on: string | null
          closed_reason: Database["public"]["Enums"]["closed_reason"] | null
          created_at: string
          cv_id: number | null
          id: number
          job_id: number
          next_step: string
          status: Database["public"]["Enums"]["application_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_on?: string | null
          closed_reason?: Database["public"]["Enums"]["closed_reason"] | null
          created_at?: string
          cv_id?: number | null
          id?: never
          job_id: number
          next_step?: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
          user_id?: string
        }
        Update: {
          applied_on?: string | null
          closed_reason?: Database["public"]["Enums"]["closed_reason"] | null
          created_at?: string
          cv_id?: number | null
          id?: never
          job_id?: number
          next_step?: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_cv_id_user_id_fkey"
            columns: ["cv_id", "user_id"]
            referencedRelation: "cvs"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "applications_user_id_job_id_fkey"
            columns: ["user_id", "job_id"]
            referencedRelation: "matches"
            referencedColumns: ["user_id", "job_id"]
          },
        ]
      }
      companies: {
        Row: {
          created_at: string
          id: number
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          name: string
        }
        Update: {
          created_at?: string
          id?: never
          name?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          application_id: number
          created_at: string
          email: string
          id: number
          link: string
          name: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: number
          created_at?: string
          email?: string
          id?: never
          link?: string
          name: string
          role?: string
          user_id?: string
        }
        Update: {
          application_id?: number
          created_at?: string
          email?: string
          id?: never
          link?: string
          name?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_application_id_user_id_fkey"
            columns: ["application_id", "user_id"]
            referencedRelation: "applications"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      cvs: {
        Row: {
          content: string
          created_at: string
          id: number
          is_active: boolean
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: never
          is_active?: boolean
          name: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: never
          is_active?: boolean
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          application_id: number
          created_at: string
          details: string
          done_at: string | null
          ends_at: string | null
          happens_at: string
          has_time: boolean
          id: number
          title: string
          type: Database["public"]["Enums"]["event_type"]
          url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: number
          created_at?: string
          details?: string
          done_at?: string | null
          ends_at?: string | null
          happens_at: string
          has_time?: boolean
          id?: never
          title: string
          type: Database["public"]["Enums"]["event_type"]
          url?: string
          user_id?: string
        }
        Update: {
          application_id?: number
          created_at?: string
          details?: string
          done_at?: string | null
          ends_at?: string | null
          happens_at?: string
          has_time?: boolean
          id?: never
          title?: string
          type?: Database["public"]["Enums"]["event_type"]
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_application_id_user_id_fkey"
            columns: ["application_id", "user_id"]
            referencedRelation: "applications"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      job_boards: {
        Row: {
          created_at: string
          id: number
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          url: string
        }
        Update: {
          created_at?: string
          id?: never
          url?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          company_id: number | null
          created_at: string
          description: string
          fingerprint: string
          id: number
          is_open: boolean
          last_checked_at: string
          location: string
          posted_on: string | null
          salary: string
          source: string
          title: string
          url: string
          url_key: string
          via_company_id: number | null
        }
        ComputedFields: never
        Insert: {
          company_id?: number | null
          created_at?: string
          description?: string
          fingerprint: string
          id?: never
          is_open?: boolean
          last_checked_at?: string
          location?: string
          posted_on?: string | null
          salary?: string
          source?: string
          title: string
          url: string
          url_key: string
          via_company_id?: number | null
        }
        Update: {
          company_id?: number | null
          created_at?: string
          description?: string
          fingerprint?: string
          id?: never
          is_open?: boolean
          last_checked_at?: string
          location?: string
          posted_on?: string | null
          salary?: string
          source?: string
          title?: string
          url?: string
          url_key?: string
          via_company_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_via_company_id_fkey"
            columns: ["via_company_id"]
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          created_at: string
          decided_at: string | null
          decision: Database["public"]["Enums"]["decision"]
          decision_reason: string
          evaluated_at: string | null
          evaluation: Json | null
          fit: Database["public"]["Enums"]["fit"] | null
          job_id: number
          reasons: string[]
          score: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decision?: Database["public"]["Enums"]["decision"]
          decision_reason?: string
          evaluated_at?: string | null
          evaluation?: Json | null
          fit?: Database["public"]["Enums"]["fit"] | null
          job_id: number
          reasons?: string[]
          score?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decision?: Database["public"]["Enums"]["decision"]
          decision_reason?: string
          evaluated_at?: string | null
          evaluation?: Json | null
          fit?: Database["public"]["Enums"]["fit"] | null
          job_id?: number
          reasons?: string[]
          score?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_job_id_fkey"
            columns: ["job_id"]
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_job_id_fkey"
            columns: ["job_id"]
            referencedRelation: "my_jobs"
            referencedColumns: ["job_id"]
          },
        ]
      }
      notes: {
        Row: {
          application_id: number
          body: string
          created_at: string
          id: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: number
          body: string
          created_at?: string
          id?: never
          updated_at?: string
          user_id?: string
        }
        Update: {
          application_id?: number
          body?: string
          created_at?: string
          id?: never
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_application_id_user_id_fkey"
            columns: ["application_id", "user_id"]
            referencedRelation: "applications"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      search_targets: {
        Row: {
          country: string
          exclude: string[]
          goal: string
          location: string
          min_salary: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          country: string
          exclude?: string[]
          goal: string
          location?: string
          min_salary?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          country?: string
          exclude?: string[]
          goal?: string
          location?: string
          min_salary?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      worker: {
        Row: {
          is_the_only_row: boolean
          seen_at: string
        }
        ComputedFields: never
        Insert: {
          is_the_only_row?: boolean
          seen_at?: string
        }
        Update: {
          is_the_only_row?: boolean
          seen_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      my_jobs: {
        Row: {
          application_id: number | null
          application_updated_at: string | null
          applied_on: string | null
          closed_reason: Database["public"]["Enums"]["closed_reason"] | null
          company: string | null
          decision: Database["public"]["Enums"]["decision"] | null
          decision_reason: string | null
          evaluation: Json | null
          fit: Database["public"]["Enums"]["fit"] | null
          found_at: string | null
          is_open: boolean | null
          job_id: number | null
          last_checked_at: string | null
          location: string | null
          next_step: string | null
          reasons: string[] | null
          salary: string | null
          score: number | null
          source: string | null
          status: Database["public"]["Enums"]["application_status"] | null
          title: string | null
          url: string | null
          via_company: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      next_steps: {
        Row: {
          application_id: number | null
          company: string | null
          ends_at: string | null
          happens_at: string | null
          has_time: boolean | null
          is_past: boolean | null
          job_title: string | null
          step_id: number | null
          title: string | null
          url: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      worker_status: {
        Row: {
          is_on: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_own_job: {
        Args: {
          p_company: string
          p_fingerprint: string
          p_source: string
          p_status?: Database["public"]["Enums"]["application_status"]
          p_title: string
          p_today?: string
          p_url: string
          p_url_key: string
        }
        Returns: number
      }
      day_of_person: { Args: { p_today: string }; Returns: string }
      decide_job: {
        Args: {
          p_decision: Database["public"]["Enums"]["decision"]
          p_job_id: number
          p_reason?: string
        }
        Returns: undefined
      }
      save_profile: {
        Args: {
          p_country: string
          p_cv: string
          p_cv_name: string
          p_exclude?: string[]
          p_goal: string
          p_location?: string
          p_min_salary?: string
        }
        Returns: undefined
      }
      set_application_status: {
        Args: {
          p_application_id: number
          p_closed_reason?: Database["public"]["Enums"]["closed_reason"]
          p_status: Database["public"]["Enums"]["application_status"]
          p_today?: string
        }
        Returns: undefined
      }
      start_search: { Args: { p_limit: number }; Returns: number }
      stop_search: { Args: never; Returns: undefined }
    }
    Enums: {
      application_status:
        | "to_send"
        | "sent"
        | "test"
        | "interview"
        | "offer"
        | "closed"
      closed_reason:
        | "rejected_by_company"
        | "posting_closed"
        | "withdrawn"
        | "no_answer"
        | "unknown"
      decision: "pending" | "liked" | "rejected"
      event_type:
        | "status_change"
        | "interview"
        | "test"
        | "deadline"
        | "email"
        | "other"
      fit: "high" | "medium" | "low"
      log_kind: "stage" | "query" | "note" | "job" | "problem"
      run_kind: "search" | "evaluation"
      run_status: "waiting" | "running" | "done" | "stopped" | "failed"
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
      application_status: [
        "to_send",
        "sent",
        "test",
        "interview",
        "offer",
        "closed",
      ],
      closed_reason: [
        "rejected_by_company",
        "posting_closed",
        "withdrawn",
        "no_answer",
        "unknown",
      ],
      decision: ["pending", "liked", "rejected"],
      event_type: [
        "status_change",
        "interview",
        "test",
        "deadline",
        "email",
        "other",
      ],
      fit: ["high", "medium", "low"],
      log_kind: ["stage", "query", "note", "job", "problem"],
      run_kind: ["search", "evaluation"],
      run_status: ["waiting", "running", "done", "stopped", "failed"],
    },
  },
} as const
