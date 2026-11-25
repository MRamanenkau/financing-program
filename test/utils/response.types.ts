export type DataBody<T> = {
  data: T;
};

export type ErrorBody = {
  code: string;
  details?: Record<string, unknown>;
  status: number;
};

export type MeItem = {
  userId: string;
};
