import mongoose, { Schema, Document } from 'mongoose';
import { USER_BRANDS_SCHEMA_FIELD } from './shared/brandField';
import type { BrandKey } from '@/lib/brands';

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  salt: string;
  role: string;
  name?: string;
  /** Brand workspaces this user can open. Missing = [default brand] (mps in this project). */
  brands?: BrandKey[];
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema: Schema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    salt: { type: String, required: true },
    role: { type: String, default: 'admin' },
    name: { type: String, default: 'Admin' },
    brands: USER_BRANDS_SCHEMA_FIELD,
  },
  { timestamps: true }
);

const UserModel = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
export default UserModel as mongoose.Model<IUser>;
