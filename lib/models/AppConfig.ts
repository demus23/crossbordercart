// lib/models/AppConfig.ts — small key/value store for admin-configurable defaults.
// Keys in use: "shipping.defaultHandlingFeeAED"
import mongoose, { Schema } from "mongoose";

export interface IAppConfig {
  key: string;
  value: any;
  updatedBy?: string;
  updatedAt?: Date;
}

const AppConfigSchema = new Schema<IAppConfig>(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: Schema.Types.Mixed },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

export const AppConfig =
  (mongoose.models.AppConfig as mongoose.Model<IAppConfig>) ||
  mongoose.model<IAppConfig>("AppConfig", AppConfigSchema);

export async function getConfig<T>(key: string, fallback: T): Promise<T> {
  const doc = (await AppConfig.findOne({ key }).lean()) as IAppConfig | null;
  return (doc?.value ?? fallback) as T;
}

export async function setConfig(key: string, value: any, updatedBy?: string) {
  await AppConfig.updateOne({ key }, { $set: { value, updatedBy } }, { upsert: true });
}
