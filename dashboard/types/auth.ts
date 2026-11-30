export type Role = "ADMIN" | "MANAGER" | "COLLABORATOR";
export type VehicleCheckMode = "FULL" | "SIMPLE";

export type User = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  vehicleCheckMode: VehicleCheckMode;
};

export type LoginPayload = {
  email: string;
  password: string;
};

export type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: User;
};
