import axios from "axios";

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api",
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = window.localStorage.getItem("accessToken");
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// On a 401, attempt one silent refresh via the httpOnly cookie before
// giving up and letting the caller redirect to /login.
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && original && !original._retry && !original.url?.startsWith("/auth/") && !original.url?.startsWith("/hotspot/") && !original.url?.startsWith("/portal/") && !original.url?.startsWith("/renewal/")) {
      original._retry = true;
      try {
        const { data } = await api.post("/auth/refresh");
        window.localStorage.setItem("accessToken", data.accessToken);
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(original);
      } catch {
        window.localStorage.removeItem("accessToken");
      }
    }
    return Promise.reject(error);
  }
);
