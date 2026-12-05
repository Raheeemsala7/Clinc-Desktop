import z from "zod";

export const quickPatientSchema = (t?: any) =>
    z.object({
          fullName: z
            .string()
            .trim()
            .min(1, 'اسم المريض مطلوب')
            .refine(
              (val) => val.trim().split(/\s+/).filter(Boolean).length >= 4,
              'يجب إدخال اسم المريض رباعياً على الأقل (أربعة مقاطع)'
            ),
          phone: z
            .string()
            .trim()
            .min(10, 'يرجى إدخال رقم هاتف صحيح لا يقل عن 10 أرقام'),
          ageUnit: z.enum(['years', 'months']).default('years'),
          age: z.number({ error: 'السن مطلوب ويجب أن يكون رقماً' }).optional(),
          isChild: z.boolean().optional(),
          gender: z.enum(['MALE', 'FEMALE'], {
            message: 'يرجى تحديد النوع',
          }),
          maritalStatus: z.enum(['SINGLE', 'MARRIED', 'WIDOWED', 'DIVORCED'], {
            message: 'يرجى تحديد الحالة الاجتماعية',
          }),
          occupation: z.string().optional(),
          address: z.string().optional(),
          hasChronicDisease: z.boolean(),
          chronicDiseases: z.array(z.string()),
    })
    .refine(
        (data) => {
            if (data.hasChronicDisease) {
                return Array.isArray(data.chronicDiseases) && data.chronicDiseases.length > 0;
            }
            return true;
        },
        {
            message: 'يرجى اختيار مرض مزمن واحد على الأقل',
            path: ['chronicDiseases'],
        }
    )
    .refine(
        (data) => {
            if (data.ageUnit === 'months') {
                return data.age !== undefined && data.age >= 1 && data.age <= 23;
            }
            return data.age !== undefined && data.age >= 1 && data.age <= 120;
        },
        (data) => ({
            message: data.ageUnit === 'months'
                ? 'العمر بالشهور يجب أن يكون بين 1 و23 شهراً'
                : 'السن يجب أن يكون بين 1 و120 سنة',
            path: ['age'],
        })
    );
