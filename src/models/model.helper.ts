import mongoose, { type Model, type Schema } from "mongoose";

export function getOrCreateModel<T>(name: string, schema: Schema<T>): Model<T> {
  const existingModel = mongoose.models[name];

  if (existingModel) {
    return existingModel as Model<T>;
  }

  return mongoose.model<T>(name, schema);
}
