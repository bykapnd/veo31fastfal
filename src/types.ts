export interface User {
  id: string;
  username: string;
  api_key: string;
  is_admin: boolean;
  credits: number;
  created_at: string;
  auth_id?: string;
}

export interface GenerationHistory {
  id: string;
  user_id: string;
  prompt: string;
  image_url: string | null;
  image_url_2: string | null;
  aspect_ratio: string;
  duration: number;
  resolution: string;
  audio_enabled: boolean;
  credits_used: number;
  video_url: string | null;
  status: string;
  created_at: string;
  completed_at: string | null;
}

export interface CreditPricing {
  id: string;
  duration: number;
  audio_enabled: boolean;
  price: number;
  created_at: string;
  updated_at: string;
}

export interface ApiKey {
  id: string;
  user_id: string;
  api_key: string;
  credits: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
