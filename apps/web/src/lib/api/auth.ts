import { authResponseSchema, type LoginInput, type RegisterInput } from '@jobhunt/shared';
import { api } from './browser';

export const register = (input: RegisterInput) =>
  api('/api/auth/register', { method: 'POST', body: input, schema: authResponseSchema });

export const login = (input: LoginInput) =>
  api('/api/auth/login', { method: 'POST', body: input, schema: authResponseSchema });

export const logout = () => api<void>('/api/auth/logout', { method: 'POST' });
