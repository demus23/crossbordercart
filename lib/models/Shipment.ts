// lib/models/Shipment.ts
import mongoose, { Schema, Types } from "mongoose";

export type ShipmentStatus =
  | "draft"
  | "rated"
  | "label_purchased"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "return_to_sender"
  | "exception"
  | "cancelled";

export type ShipmentPaymentStatus =
  | "unpaid"
  | "pending"
  | "pending_payment"
  | "paid"
  | "refunded";

export type ShipmentPricingMode = "automatic" | "manual";
// "online" = awaiting online payment; the rest = payment received via that channel.
export type ShipmentPaymentMethod = "online" | "stripe" | "ziina" | "bank_transfer" | "cash" | "other";

export interface IShipmentEvent {
  _id?: Types.ObjectId;
  code?: string;
  status: string;
  description?: string;
  location?: string;
  createdAt: Date;
}

export interface IShipmentActivity {
  _id?: Types.ObjectId;
  at: Date;
  type: string;
  payload?: any;
}

export interface IShipment {
  _id: Types.ObjectId;

  orderId?: string;

  currency: string;
  priceAED?: number;

  packageIds?: Types.ObjectId[];
  packageId?: Types.ObjectId | null;

  userId?: Types.ObjectId | null;
  user?: Types.ObjectId | null;

  customerEmail?: string | null;
  userEmail?: string | null;
  suiteId?: string | null;

  packageTrackingNumber?: string | null;

  isPaid?: boolean;
  paidAt?: Date;

  paymentStatus?: ShipmentPaymentStatus;

  checkoutUrl?: string | null;
  invoiceNo?: string | null;

  // Pricing (all AED). priceAED stays the total the customer pays.
  pricingMode?: ShipmentPricingMode;
  courierCostAED?: number | null;      // what CBC pays the courier (internal)
  courierAdjustmentAED?: number | null; // extra the courier billed later, e.g. re-measured size (internal)
  packagingCostAED?: number | null;     // boxes, tape, bubble wrap (internal)
  costNote?: string | null;             // internal note about costs
  shippingPriceAED?: number | null;    // customer-facing shipping line
  handlingFeeAED?: number | null;      // CBC handling line
  estimatedDelivery?: string | null;
  quoteRequestId?: Types.ObjectId | null;

  paymentMethod?: ShipmentPaymentMethod | null;
  manualPaymentRef?: string | null;
  trustpilotInvitedAt?: Date | null;
  paymentId?: Types.ObjectId | null;

  to: {
    name?: string;
    line1: string;
    line2?: string;
    city: string;
    postalCode?: string;
    country: string;
    phone?: string;
    email?: string;
  };

  from: {
    name?: string;
    line1: string;
    line2?: string;
    city: string;
    postalCode?: string;
    country: string;
    phone?: string;
    email?: string;
  };

  weightKg: number;

  dims?: {
    L?: number;
    W?: number;
    H?: number;
  };

  parcel?: {
    length?: number;
    width?: number;
    height?: number;
    weight?: number;
  };

  providerShipmentId?: string;
  selectedRateId?: string;

  speed?: string;

  carrier?: string;
  carrierSlug?: string;
  service?: string;

  trackingNumber?: string;

  currentLocation?: string | null;
  shippedAt?: Date | null;
  deliveredAt?: Date | null;

  labelUrl?: string;

  status: ShipmentStatus;

  ratesSnapshot?: any[];
  activity?: IShipmentActivity[];
  events?: IShipmentEvent[];

  createdAt: Date;
  updatedAt: Date;
}

const ShipmentEventSchema = new Schema<IShipmentEvent>(
  {
    code: {
      type: String,
      trim: true,
    },

    status: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      trim: true,
    },

    location: {
      type: String,
      trim: true,
    },

    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: true,
  }
);

const ShipmentActivitySchema = new Schema<IShipmentActivity>(
  {
    at: {
      type: Date,
      default: Date.now,
    },

    type: {
      type: String,
      default: "status",
      trim: true,
    },

    payload: {
      type: Schema.Types.Mixed,
    },
  },
  {
    _id: true,
  }
);

const ShipmentSchema = new Schema<IShipment>(
  {
    orderId: {
      type: String,
      index: true,
      trim: true,
    },

    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: "AED",
    },

    priceAED: {
      type: Number,
      required: false,
      min: 0,
    },

    packageIds: [
      {
        type: Schema.Types.ObjectId,
        ref: "Package",
      },
    ],

    packageId: {
      type: Schema.Types.ObjectId,
      ref: "Package",
      default: null,
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    customerEmail: {
      type: String,
      index: true,
      sparse: true,
      trim: true,
      lowercase: true,
    },

    userEmail: {
      type: String,
      index: true,
      sparse: true,
      trim: true,
      lowercase: true,
    },

    suiteId: {
      type: String,
      index: true,
      sparse: true,
      trim: true,
    },

    packageTrackingNumber: {
      type: String,
      default: null,
      trim: true,
    },

    isPaid: {
      type: Boolean,
      default: false,
      index: true,
    },

    paidAt: {
      type: Date,
      default: null,
    },

    paymentStatus: {
      type: String,
      enum: [
        "unpaid",
        "pending",
        "pending_payment",
        "paid",
        "refunded",
      ],
      default: "unpaid",
      index: true,
    },

    checkoutUrl: {
      type: String,
      default: null,
    },

    invoiceNo: {
      type: String,
      default: null,
      index: true,
      sparse: true,
      trim: true,
    },

    paymentId: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
    },

    pricingMode: {
      type: String,
      enum: ["automatic", "manual"],
      default: "automatic",
      index: true,
    },
    // INTERNAL — select:false so no query returns it unless it asks for "+courierCostAED".
    courierCostAED: { type: Number, min: 0, default: null, select: false },
    courierAdjustmentAED: { type: Number, default: null, select: false }, // can be negative (refund)
    packagingCostAED: { type: Number, min: 0, default: null, select: false },
    costNote: { type: String, trim: true, default: null, select: false },
    shippingPriceAED: { type: Number, min: 0, default: null },
    handlingFeeAED: { type: Number, min: 0, default: null },
    estimatedDelivery: { type: String, trim: true, default: null },
    quoteRequestId: {
      type: Schema.Types.ObjectId,
      ref: "ShippingQuoteRequest",
      default: null,
      index: true,
      sparse: true,
    },
    paymentMethod: {
      type: String,
      enum: ["online", "stripe", "ziina", "bank_transfer", "cash", "other", null],
      default: null,
    },
    manualPaymentRef: { type: String, trim: true, default: null },
    trustpilotInvitedAt: { type: Date, default: null },

    to: {
      name: {
        type: String,
        trim: true,
      },

      line1: {
        type: String,
        required: true,
        trim: true,
      },

      line2: {
        type: String,
        trim: true,
      },

      city: {
        type: String,
        required: true,
        trim: true,
      },

      postalCode: {
        type: String,
        trim: true,
      },

      country: {
        type: String,
        required: true,
        trim: true,
      },

      phone: {
        type: String,
        trim: true,
      },

      email: {
        type: String,
        trim: true,
        lowercase: true,
      },
    },

    from: {
      name: {
        type: String,
        trim: true,
      },

      line1: {
        type: String,
        required: true,
        trim: true,
      },

      line2: {
        type: String,
        trim: true,
      },

      city: {
        type: String,
        required: true,
        trim: true,
      },

      postalCode: {
        type: String,
        trim: true,
      },

      country: {
        type: String,
        required: true,
        trim: true,
      },

      phone: {
        type: String,
        trim: true,
      },

      email: {
        type: String,
        trim: true,
        lowercase: true,
      },
    },

    weightKg: {
      type: Number,
      required: true,
      min: 0,
    },

    dims: {
      L: {
        type: Number,
        min: 0,
      },

      W: {
        type: Number,
        min: 0,
      },

      H: {
        type: Number,
        min: 0,
      },
    },

    parcel: {
      length: {
        type: Number,
        min: 0,
      },

      width: {
        type: Number,
        min: 0,
      },

      height: {
        type: Number,
        min: 0,
      },

      weight: {
        type: Number,
        min: 0,
      },
    },

    providerShipmentId: {
      type: String,
      index: true,
      sparse: true,
      trim: true,
    },

    selectedRateId: {
      type: String,
      trim: true,
    },

    speed: {
      type: String,
      trim: true,
    },

    carrier: {
      type: String,
      trim: true,
    },

    carrierSlug: {
      type: String,
      index: true,
      sparse: true,
      trim: true,
      lowercase: true,
    },

    service: {
      type: String,
      trim: true,
    },

    trackingNumber: {
  type: String,
  index: true,
  sparse: true,
  trim: true,
},

currentLocation: {
  type: String,
  default: null,
  trim: true,
},

shippedAt: {
  type: Date,
  default: null,
},

deliveredAt: {
  type: Date,
  default: null,
},

labelUrl: {
  type: String,
},

    status: {
      type: String,
      enum: [
        "draft",
        "rated",
        "label_purchased",
        "in_transit",
        "out_for_delivery",
        "delivered",
        "return_to_sender",
        "exception",
        "cancelled",
      ],
      default: "draft",
      index: true,
    },

    events: {
      type: [ShipmentEventSchema],
      default: [],
    },

    // INTERNAL pricing snapshot (cost, fuel, margin) — hidden by default like courierCostAED.
    ratesSnapshot: {
      type: [Schema.Types.Mixed],
      default: [],
      select: false,
    },

    activity: {
      type: [ShipmentActivitySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

ShipmentSchema.index({
  status: 1,
  createdAt: -1,
});

ShipmentSchema.index({
  paymentStatus: 1,
  createdAt: -1,
});

ShipmentSchema.index({
  updatedAt: -1,
});

ShipmentSchema.index({
  userId: 1,
  createdAt: -1,
});

ShipmentSchema.index({
  customerEmail: 1,
  createdAt: -1,
});

ShipmentSchema.index({
  packageIds: 1,
});

ShipmentSchema.index({
  trackingNumber: 1,
  createdAt: -1,
});

export const Shipment =
  (mongoose.models.Shipment as mongoose.Model<IShipment>) ||
  mongoose.model<IShipment>("Shipment", ShipmentSchema);