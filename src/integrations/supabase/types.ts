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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      admin_logins: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      archived_matches: {
        Row: {
          away_name: string
          away_score: number | null
          away_team_id: string | null
          cancelled: boolean
          deleted_at: string
          home_name: string
          home_score: number | null
          home_team_id: string | null
          id: string
          kickoff: string
          league: string
        }
        ComputedFields: never
        Insert: {
          away_name: string
          away_score?: number | null
          away_team_id?: string | null
          cancelled?: boolean
          deleted_at?: string
          home_name: string
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          kickoff: string
          league?: string
        }
        Update: {
          away_name?: string
          away_score?: number | null
          away_team_id?: string | null
          cancelled?: boolean
          deleted_at?: string
          home_name?: string
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          kickoff?: string
          league?: string
        }
        Relationships: []
      }
      coupon_selections: {
        Row: {
          away_name: string
          coupon_id: string
          home_name: string
          id: string
          label: string | null
          market_key: string
          match_id: string | null
          odd: number
          status: string
        }
        ComputedFields: never
        Insert: {
          away_name: string
          coupon_id: string
          home_name: string
          id?: string
          label?: string | null
          market_key: string
          match_id?: string | null
          odd: number
          status?: string
        }
        Update: {
          away_name?: string
          coupon_id?: string
          home_name?: string
          id?: string
          label?: string | null
          market_key?: string
          match_id?: string | null
          odd?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "coupon_selections_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupon_selections_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          created_at: string
          id: string
          payout: number
          player_id: string
          stake: number
          status: string
          total_odds: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          payout?: number
          player_id: string
          stake: number
          status?: string
          total_odds: number
        }
        Update: {
          created_at?: string
          id?: string
          payout?: number
          player_id?: string
          stake?: number
          status?: string
          total_odds?: number
        }
        Relationships: [
          {
            foreignKeyName: "coupons_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          away_score: number | null
          away_team_id: string
          cancelled: boolean
          created_at: string
          extras: NonNullable<Json>
          favorite: string | null
          home_score: number | null
          home_team_id: string
          id: string
          kickoff: string
          league: string
          odds: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          away_score?: number | null
          away_team_id: string
          cancelled?: boolean
          created_at?: string
          extras?: NonNullable<Json>
          favorite?: string | null
          home_score?: number | null
          home_team_id: string
          id?: string
          kickoff: string
          league?: string
          odds?: NonNullable<Json>
        }
        Update: {
          away_score?: number | null
          away_team_id?: string
          cancelled?: boolean
          created_at?: string
          extras?: NonNullable<Json>
          favorite?: string | null
          home_score?: number | null
          home_team_id?: string
          id?: string
          kickoff?: string
          league?: string
          odds?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "matches_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          balance: number
          created_at: string
          id: string
          is_admin: boolean
          name: string
          name_key: string
          password_hash: string | null
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          is_admin?: boolean
          name: string
          name_key: string
          password_hash?: string | null
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          is_admin?: boolean
          name?: string
          name_key?: string
          password_hash?: string | null
        }
        Relationships: []
      }
      teams: {
        Row: {
          created_at: string
          id: string
          logo: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          logo?: string | null
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          logo?: string | null
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_points: {
        Args: { p_amount: number; p_player: string }
        Returns: number
      }
      cancel_match: { Args: { p_match: string }; Returns: undefined }
      evaluate_coupon: { Args: { p_coupon: string }; Returns: undefined }
      place_coupon: {
        Args: { p_picks: Json; p_player: string; p_stake: number }
        Returns: string
      }
      remove_match: { Args: { p_match: string }; Returns: undefined }
      settle_match: {
        Args: {
          p_away: number
          p_home: number
          p_keys: string[]
          p_match: string
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
