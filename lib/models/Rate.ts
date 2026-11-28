import mongoose, { Schema, models, model } from "mongoose";

// One automatic rate per (destination country, courier).
// `carrier` is a lowercase courier key: "aramex" | "dhl" | "ups" | "fedex" | "wasla" | ...
// Rates saved before couriers were introduced are migrated to "aramex" (see lib/rateLookup.ts).
export interface IRate {
  country: string;
  countryCode: string;
  carrier: string;
  pricePerKg: number;
  fuelPercent: number;
  profitPercent: number;
  stripePercent: number;
  active: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const RateSchema = new Schema<IRate>(
  {
    country: { type: String, required: true },
    countryCode: { type: String, required: true, uppercase: true },
    carrier: { type: String, required: true, lowercase: true, trim: true, default: "aramex" },
    pricePerKg: { type: Number, required: true },
    fuelPercent: { type: Number, default: 10 },
    profitPercent: { type: Number, default: 20 },
    stripePercent: { type: Number, default: 3 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Was { countryCode: 1 } unique — replaced so one country can have a rate per courier.
RateSchema.index({ countryCode: 1, carrier: 1 }, { unique: true });

export const Rate = (models.Rate as mongoose.Model<IRate>) || model<IRate>("Rate", RateSchema);
