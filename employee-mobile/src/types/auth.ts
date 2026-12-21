export interface LoginRequest {
  organization_id: string;
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  organization_id: string;
  email: string;
  role_ids: string[];
  employee_id: string | null;
  status: string;
  role_names: string[];
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}
