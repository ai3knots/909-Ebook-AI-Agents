import mongoose, { Schema, type Document } from 'mongoose';

/** A test invoice whose payment is simulated (see src/lib/paymentSimulationConfig.ts). Auto-deleted after 7 days. */
export interface ISimulatedPayment extends Document {
  shareToken: string;
  email: string;
  amount: number;
  checks: number;
  paidAt?: Date;
  createdAt: Date;
}

const SimulatedPaymentSchema = new Schema<ISimulatedPayment>({
  shareToken: { type: String, required: true, unique: true },
  email: { type: String, required: true },
  amount: { type: Number, required: true },
  checks: { type: Number, default: 0 },
  paidAt: { type: Date },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 },
});

const SimulatedPaymentModel =
  (mongoose.models.SimulatedPayment as mongoose.Model<ISimulatedPayment>) ||
  mongoose.model<ISimulatedPayment>('SimulatedPayment', SimulatedPaymentSchema);

export default SimulatedPaymentModel;
