import mongoose, { Schema, Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { transformOptions } from './base';

export type EndoscopyVideoStatus = 'PENDING' | 'LINKED';

export interface IEndoscopyVideo extends Document {
  id: string;
  patientId?: string | null;
  appointmentId?: string | null;
  patientName?: string | null;
  title: string;
  fileName: string;
  relativePath: string;
  fileSize: number;
  recordedAt: Date;
  visitDate: string;
  status: EndoscopyVideoStatus;
  notes?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const EndoscopyVideoSchema = new Schema(
  {
    _id: { type: String, default: uuidv4 },
    patientId: { type: String, ref: 'Patient', default: null, index: true },
    appointmentId: { type: String, ref: 'Appointment', default: null, index: true },
    patientName: { type: String, default: null },
    title: { type: String, required: true, trim: true },
    fileName: { type: String, required: true, trim: true },
    relativePath: { type: String, required: true, trim: true, index: true },
    fileSize: { type: Number, default: 0 },
    recordedAt: { type: Date, default: Date.now, index: true },
    visitDate: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['PENDING', 'LINKED'],
      default: 'PENDING',
      index: true,
    },
    notes: { type: String, default: null },
  },
  { timestamps: true, toJSON: transformOptions, toObject: transformOptions }
);

EndoscopyVideoSchema.index({ patientId: 1, recordedAt: -1 });
EndoscopyVideoSchema.index({ status: 1, recordedAt: -1 });

export const EndoscopyVideo =
  mongoose.models.EndoscopyVideo ||
  mongoose.model<IEndoscopyVideo>('EndoscopyVideo', EndoscopyVideoSchema);
