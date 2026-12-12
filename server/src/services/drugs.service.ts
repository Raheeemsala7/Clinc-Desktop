import { ClinicNote, Drug, DrugForm, Prescription, Setting } from '../models';

const DEFAULT_CLINIC_NOTES: string[] = [
  'الإكثار من شرب المياه (2-3 لتر يوميا)',
  'تجنب المأكولات الحارة- الدسمة- المياه الغازية- الحمضيات- القهوة- الزنجبيل- النعناع',
  'تجنب النوم بعد الطعام مباشرة (فاصل زمني 3 ساعات)',
  'متابعة التنفس أثناء النوم',
  'CBC, PT, PTT, INR, SGPT, Creat., Random bl sugar',
  'الراحة الصوتية التامة وتجنب التحدث بصوت مرتفع',
  'استنشاق بخار ماء دافئ وتجنب التيارات الهوائية المباشرة والأتربة',
  'عدم استخدام أعواد تنظيف الأذن أو إدخال الماء للأذن',
];

const DEFAULT_DRUG_FORMS: Array<{ name: string; nameAr: string; defaultDose: string; isCustom: boolean }> = [
  { name: 'Tablet', nameAr: 'أقراص', defaultDose: 'قرص واحد', isCustom: false },
  { name: 'ODT', nameAr: 'أقراص تذوب في الفم', defaultDose: 'قرص واحد يذوب بالفم', isCustom: false },
  { name: 'ODF', nameAr: 'شرائط تذوب في الفم', defaultDose: 'شريط واحد يذوب على اللسان', isCustom: false },
  { name: 'Capsule', nameAr: 'كبسولات', defaultDose: '1 كبسولة', isCustom: false },
  { name: 'Syrup', nameAr: 'شراب', defaultDose: '5 سم', isCustom: false },
  { name: 'Suspension', nameAr: 'معلق', defaultDose: '5 سم', isCustom: false },
  { name: 'Oral Drops', nameAr: 'نقط بالفم', defaultDose: '5 نقط بالفم', isCustom: false },
  { name: 'Oral Solution', nameAr: 'محلول فموي', defaultDose: '5 سم', isCustom: false },
  { name: 'Effervescent Tablet', nameAr: 'أقراص فوارة', defaultDose: 'قرص فوار في نصف كوب ماء', isCustom: false },
  { name: 'Chewable Tablet', nameAr: 'أقراص للمضغ', defaultDose: 'قرص للمضغ', isCustom: false },
  { name: 'Sublingual Tablet', nameAr: 'أقراص تحت اللسان', defaultDose: 'قرص تحت اللسان', isCustom: false },
  { name: 'Injection', nameAr: 'حقن', defaultDose: 'حقنة واحدة', isCustom: false },
  { name: 'Ampoule', nameAr: 'أمبول', defaultDose: 'حقنة واحدة', isCustom: false },
  { name: 'Vial', nameAr: 'فيال', defaultDose: 'حقنة واحدة', isCustom: false },
  { name: 'Cream', nameAr: 'كريم', defaultDose: 'دهان موضعي طبقة رقيقة صباحاً ومساءً', isCustom: false },
  { name: 'Ointment', nameAr: 'مرهم', defaultDose: 'دهان موضعي خفيف على المنطقة المصابة', isCustom: false },
  { name: 'Gel', nameAr: 'جل موضعي', defaultDose: 'دهان جل موضعي طبقة رقيقة على المكان المصاب', isCustom: false },
  { name: 'Lotion', nameAr: 'لوشن', defaultDose: 'دهان لوشن موضعي مع التدليك الخفيف', isCustom: false },
  { name: 'Eye Drops', nameAr: 'نقط عين', defaultDose: 'نقطة واحدة بالعين المصابة', isCustom: false },
  { name: 'Eye Ointment', nameAr: 'مرهم عين', defaultDose: 'دهان مرهم داخل جفن العين ليلاً', isCustom: false },
  { name: 'Ear Drops', nameAr: 'نقط أذن', defaultDose: '3 نقط بالأذن المصابة', isCustom: false },
  { name: 'Ear Spray', nameAr: 'بخاخ أذن', defaultDose: 'بخة واحدة بالأذن', isCustom: false },
  { name: 'Nasal Drops', nameAr: 'نقط أنف', defaultDose: 'نقطتين في كل فتحة أنف', isCustom: false },
  { name: 'Nasal Spray', nameAr: 'بخاخ أنف', defaultDose: 'بخة واحدة في كل فتحة أنف', isCustom: false },
  { name: 'Nasal Gel', nameAr: 'جل أنف موضعي', defaultDose: 'دهان جل موضعي داخل الأنف طبقة رقيقة', isCustom: false },
  { name: 'Nasal Wash', nameAr: 'غسول تنظيف الأنف', defaultDose: 'غسيل وتشطيف الأنف بالمحلول', isCustom: false },
  { name: 'Inhaler', nameAr: 'بخاخ استنشاق', defaultDose: 'بختين استنشاق', isCustom: false },
  { name: 'Nebulizer Solution', nameAr: 'محلول جلسات استنشاق', defaultDose: 'أمبول واحد بجهاز الاستنشاق', isCustom: false },
  { name: 'Inhalation Solution', nameAr: 'محلول استنشاق', defaultDose: 'جلسة استنشاق واحدة', isCustom: false },
  { name: 'Suppository', nameAr: 'لبوس', defaultDose: 'لبوسة واحدة', isCustom: false },
  { name: 'Vaginal Suppository', nameAr: 'لبوس مهبلي', defaultDose: 'لبوسة مهبلية مساءً', isCustom: false },
  { name: 'Vaginal Cream', nameAr: 'كريم مهبلي', defaultDose: 'دهان موضعي مساءً', isCustom: false },
  { name: 'Powder', nameAr: 'مسحوق', defaultDose: 'كيس واحد في نصف كوب ماء', isCustom: false },
  { name: 'Sachet', nameAr: 'أكياس فوار', defaultDose: 'كيس واحد في نصف كوب ماء', isCustom: false },
  { name: 'Granules', nameAr: 'حبيبات فوارة', defaultDose: 'كيس واحد في نصف كوب ماء', isCustom: false },
  { name: 'Patch', nameAr: 'لصقات جلدية', defaultDose: 'لصقة واحدة موضعية تُغير يومياً', isCustom: false },
  { name: 'Mouthwash', nameAr: 'مضمضة وغسول فم', defaultDose: 'مضمضة وغرغرة 15 مل (بدون تخفيف لمدة دقيقة ثم تبصق)', isCustom: false },
  { name: 'Oral Spray', nameAr: 'بخاخ فم وحلق', defaultDose: 'بختين بالفم والحلق', isCustom: false },
  { name: 'Lozenges', nameAr: 'أقراص استحلاب', defaultDose: 'قرص استحلاب واحد', isCustom: false },
  { name: 'Gargle', nameAr: 'غرغرة ومطهر حلق', defaultDose: 'مضمضة وغرغرة 15 مل لمدة دقيقة ثم تبصق', isCustom: false },
];

export class DrugsService {
  /**
   * إعادة حساب عدد مرات الصرف الحقيقي لكل دواء بناءً على أحدث نسخة روشتة لكل زيارة فقط
   * (يمنع تضخم العداد الناتج عن الحفظ التلقائي أو تعديل نفس الزيارة عدة مرات)
   */
  static async recalculateAllUsageCounts(): Promise<void> {
    const counts = await Prescription.aggregate([
      { $sort: { versionNumber: -1, createdAt: -1 } },
      {
        $group: {
          _id: { $ifNull: ['$visitId', '$_id'] },
          items: { $first: '$items' },
        },
      },
      { $unwind: '$items' },
      {
        $project: {
          visitKey: '$_id',
          drugKey: { $toLower: { $trim: { input: { $ifNull: ['$items.drugName', ''] } } } },
        },
      },
      { $match: { drugKey: { $ne: '' } } },
      // منع تكرار نفس الدواء أكثر من مرة داخل نفس الزيارة في العداد
      {
        $group: {
          _id: { visitKey: '$visitKey', drugKey: '$drugKey' },
        },
      },
      {
        $group: {
          _id: '$_id.drugKey',
          realCount: { $sum: 1 },
        },
      },
    ]);

    const realCountMap = new Map<string, number>();
    for (const row of counts) {
      if (row._id) {
        realCountMap.set(String(row._id).toLowerCase().trim(), row.realCount || 0);
      }
    }

    const allDrugs = await Drug.find().select('_id name usageCount');
    const ops: any[] = [];
    for (const d of allDrugs) {
      const key = (d.name || '').toLowerCase().trim();
      const targetCount = realCountMap.get(key) ?? 0;
      if ((d.usageCount || 0) !== targetCount) {
        ops.push({
          updateOne: {
            filter: { _id: d._id },
            update: { $set: { usageCount: targetCount } },
          },
        });
      }
    }

    if (ops.length > 0) {
      await Drug.bulkWrite(ops);
    }
  }

  static async searchDrugs(query = '', limit = 5000) {
    const filter: any = { isActive: true };

    if (query.trim()) {
      const tokens = query.trim().split(/\s+/).filter(Boolean);
      const buildTokenOr = (tok: string) => {
        const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const flexible = escaped
          .replace(/[اأإآ]/g, '[اأإآ]')
          .replace(/[هة]/g, '[هة]')
          .replace(/[يى]/g, '[يى]')
          .replace(/(\d)(mg|gm|g|ml|mcg|iu|%)/gi, '$1\\s*$2');
        const rx = new RegExp(flexible, 'i');
        return [
          { name: rx },
          { concentration: rx },
          { form: rx },
          { dose: rx },
          { instructions: rx },
        ];
      };
      if (tokens.length === 1) {
        filter.$or = buildTokenOr(tokens[0]);
      } else if (tokens.length > 1) {
        filter.$and = tokens.map((tok) => ({ $or: buildTokenOr(tok) }));
      }
    }

    const drugs = await Drug.find(filter)
      .sort({ usageCount: -1, name: 1 })
      .limit(limit);

    return drugs.map((d) => ({
      id: d.id,
      name: d.name,
      form: d.form || 'Tablet',
      concentration: d.concentration || '',
      dose: d.dose || '',
      frequency: d.frequency || '',
      duration: d.duration || '',
      instructions: d.instructions || '',
      usageCount: d.usageCount || 0,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));
  }

  static async deleteDrug(id: string) {
    await Drug.findByIdAndDelete(id);
    return { success: true };
  }

  static async saveDrug(dto: {
    name: string;
    form?: string;
    concentration?: string;
    dose?: string;
    frequency?: string;
    duration?: string;
    instructions?: string;
    incrementUsage?: boolean;
  }) {
    const name = dto.name.trim();
    if (!name) return null;

    const updateOps: any = {
      $setOnInsert: { name },
      $set: {
        isActive: true,
        form: dto.form || 'Tablet',
        concentration: dto.concentration || '',
        dose: dto.dose || '',
        frequency: dto.frequency || '',
        duration: dto.duration || '',
        instructions: dto.instructions || '',
      },
    };

    if (dto.incrementUsage !== false) {
      updateOps.$inc = { usageCount: 1 };
    }

    const drug = await Drug.findOneAndUpdate(
      { name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } },
      updateOps,
      { upsert: true, new: true }
    );

    return drug.toJSON();
  }

  static async updateDrug(
    id: string,
    dto: {
      name?: string;
      form?: string;
      concentration?: string;
      dose?: string;
      frequency?: string;
      duration?: string;
      instructions?: string;
    }
  ) {
    const updateData: any = {};
    if (dto.name) updateData.name = dto.name.trim();
    if (dto.form !== undefined) updateData.form = dto.form;
    if (dto.concentration !== undefined) updateData.concentration = dto.concentration;
    if (dto.dose !== undefined) updateData.dose = dto.dose;
    if (dto.frequency !== undefined) updateData.frequency = dto.frequency;
    if (dto.duration !== undefined) updateData.duration = dto.duration;
    if (dto.instructions !== undefined) updateData.instructions = dto.instructions;

    const updated = await Drug.findByIdAndUpdate(id, { $set: updateData }, { new: true });
    return updated ? updated.toJSON() : null;
  }

  static async getDrugAnalytics(query: {
    period?: 'month' | '6months' | '1year' | 'custom';
    startDate?: string;
    endDate?: string;
  }) {
    const now = new Date();
    let from: Date | null = null;
    let to: Date = now;

    if (query.startDate && query.endDate) {
      from = new Date(query.startDate + 'T00:00:00.000Z');
      to = new Date(query.endDate + 'T23:59:59.999Z');
    } else if (query.period === '6months') {
      from = new Date();
      from.setMonth(from.getMonth() - 6);
    } else if (query.period === '1year') {
      from = new Date();
      from.setFullYear(from.getFullYear() - 1);
    } else {
      // Default: last 30 days / month
      from = new Date();
      from.setMonth(from.getMonth() - 1);
    }

    const match: any = {};
    if (from) {
      match.createdAt = { $gte: from, $lte: to };
    }

    // 1. تجميع الأدوية الأكثر وصفاً من أحدث نسخة روشتة لكل زيارة في هذه الفترة (بدون تكرار نسخ الحفظ التلقائي)
    const [aggregated, distinctVisitsAgg] = await Promise.all([
      Prescription.aggregate([
        { $match: match },
        { $sort: { versionNumber: -1, createdAt: -1 } },
        {
          $group: {
            _id: { $ifNull: ['$visitId', '$_id'] },
            items: { $first: '$items' },
            createdAt: { $first: '$createdAt' },
          },
        },
        { $unwind: '$items' },
        {
          $group: {
            _id: { $toLower: { $trim: { input: '$items.drugName' } } },
            name: { $first: '$items.drugName' },
            form: { $first: '$items.form' },
            concentration: { $first: '$items.concentration' },
            count: { $sum: 1 },
            lastPrescribed: { $max: '$createdAt' },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 50 },
      ]),
      Prescription.aggregate([
        { $match: match },
        { $group: { _id: { $ifNull: ['$visitId', '$_id'] } } },
        { $count: 'total' },
      ]),
    ]);
    const totalDistinctPrescriptions = distinctVisitsAgg[0]?.total || 0;

    // 2. إذا لم يكن هناك روشتات في الفترة، نستعين بالأدوية الأكثر استخداماً المسجلة في قاعدة البيانات
    if (aggregated.length === 0) {
      const topDrugs = await Drug.find({ isActive: true })
        .sort({ usageCount: -1 })
        .limit(20);

      const items = topDrugs.map((d) => ({
        name: d.name,
        form: d.form || 'Tablet',
        concentration: d.concentration || '',
        count: d.usageCount || 0,
        lastPrescribed: d.updatedAt || d.createdAt,
      }));

      const totalPrescribed = items.reduce((sum, item) => sum + item.count, 0);

      return {
        period: query.period || 'month',
        from: from?.toISOString(),
        to: to.toISOString(),
        totalPrescriptions: 0,
        totalItemsPrescribed: totalPrescribed,
        items,
      };
    }

    const totalItemsPrescribed = aggregated.reduce((sum, a) => sum + a.count, 0);

    return {
      period: query.period || 'month',
      from: from?.toISOString(),
      to: to.toISOString(),
      totalPrescriptions: totalDistinctPrescriptions,
      totalItemsPrescribed,
      items: aggregated.map((a) => ({
        name: a.name,
        form: a.form || 'Tablet',
        concentration: a.concentration || '',
        count: a.count,
        lastPrescribed: a.lastPrescribed,
      })),
    };
  }

  static async getForms() {
    const count = await DrugForm.countDocuments();
    if (count === 0) {
      try {
        await DrugForm.insertMany(DEFAULT_DRUG_FORMS, { ordered: false });
      } catch {
        // ignore duplicate seed errors
      }
    }
    // توحيد الصيغ الافتراضية القديمة لـ 10 سم أو ملعقة صغيرة للأنواع السائلة لتكون متغيرة بالسم
    await DrugForm.updateMany(
      { isCustom: false, defaultDose: { $in: ['10 سم بالفم', '5 سم (ملعقة صغيرة)'] } },
      { $set: { defaultDose: '5 سم' } }
    );
    const customForms = await DrugForm.find().sort({ isCustom: -1, createdAt: 1 });
    return customForms.map((f) => ({
      id: f.id,
      name: f.name,
      nameAr: f.nameAr,
      defaultDose: f.defaultDose || '',
      defaultInstructions: f.defaultInstructions || '',
      isCustom: Boolean(f.isCustom),
    }));
  }

  static async saveForm(dto: {
    name: string;
    nameAr: string;
    defaultDose?: string;
    defaultInstructions?: string;
  }) {
    const name = dto.name.trim();
    const nameAr = dto.nameAr.trim();

    const form = await DrugForm.findOneAndUpdate(
      { name },
      {
        $set: {
          name,
          nameAr,
          defaultDose: dto.defaultDose || '',
          defaultInstructions: dto.defaultInstructions || '',
          isCustom: true,
        },
      },
      { upsert: true, new: true }
    );

    return {
      id: form.id,
      name: form.name,
      nameAr: form.nameAr,
      defaultDose: form.defaultDose || '',
      defaultInstructions: form.defaultInstructions || '',
      isCustom: Boolean(form.isCustom),
    };
  }

  static async updateForm(
    id: string,
    dto: {
      name?: string;
      nameAr?: string;
      defaultDose?: string;
      defaultInstructions?: string;
    }
  ) {
    const existing = await DrugForm.findById(id);
    if (!existing) return null;

    const updateData: any = {};
    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.nameAr !== undefined) updateData.nameAr = dto.nameAr.trim();
    if (dto.defaultDose !== undefined) updateData.defaultDose = dto.defaultDose.trim();
    if (dto.defaultInstructions !== undefined) updateData.defaultInstructions = dto.defaultInstructions.trim();

    const form = await DrugForm.findByIdAndUpdate(id, { $set: updateData }, { new: true });
    if (!form) return null;

    // إذا تم تعديل اسم الشكل الدوائي، نحدّث جميع الأدوية المرتبطة بالاسم القديم تلقائياً
    if (updateData.name && existing.name && updateData.name !== existing.name) {
      await Drug.updateMany(
        { form: existing.name },
        { $set: { form: updateData.name } }
      );
    }

    return {
      id: form.id,
      name: form.name,
      nameAr: form.nameAr,
      defaultDose: form.defaultDose || '',
      defaultInstructions: form.defaultInstructions || '',
      isCustom: Boolean(form.isCustom),
    };
  }

  static async deleteForm(id: string) {
    await DrugForm.findByIdAndDelete(id);
    return { success: true };
  }

  private static async seedDefaultNotesIfNeeded() {
    const existingCount = await ClinicNote.countDocuments();
    if (existingCount > 0) return;

    const alreadySeeded = await Setting.findById('clinic_notes_seeded_v1');
    if (alreadySeeded) return;

    try {
      await ClinicNote.insertMany(
        DEFAULT_CLINIC_NOTES.map((text, idx) => ({
          text,
          usageCount: DEFAULT_CLINIC_NOTES.length - idx,
          isActive: true,
        })),
        { ordered: false }
      );
    } catch {
      // ignore duplicate seed errors
    }

    await Setting.findByIdAndUpdate(
      'clinic_notes_seeded_v1',
      { $set: { value: 'true' } },
      { upsert: true }
    );
  }

  static async searchNotes(query = '', limit = 500) {
    await DrugsService.seedDefaultNotesIfNeeded();

    const filter: any = { isActive: true };
    if (query.trim()) {
      const tokens = query.trim().split(/\s+/).filter(Boolean);
      const buildTokenRegex = (tok: string) => {
        const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const flexible = escaped
          .replace(/[اأإآ]/g, '[اأإآ]')
          .replace(/[هة]/g, '[هة]')
          .replace(/[يى]/g, '[يى]');
        return { text: new RegExp(flexible, 'i') };
      };
      if (tokens.length === 1) {
        Object.assign(filter, buildTokenRegex(tokens[0]));
      } else if (tokens.length > 1) {
        filter.$and = tokens.map((tok) => buildTokenRegex(tok));
      }
    }

    const notes = await ClinicNote.find(filter)
      .sort({ usageCount: -1, updatedAt: -1, text: 1 })
      .limit(limit);

    return notes.map((n) => ({
      id: n.id,
      text: n.text,
      usageCount: n.usageCount || 0,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    }));
  }

  static async saveNote(dto: { text: string; incrementUsage?: boolean }) {
    const cleaned = String(dto?.text || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (cleaned.length < 2) return null;

    const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await ClinicNote.findOne({
      text: { $regex: `^${escaped}$`, $options: 'i' },
    });

    if (existing) {
      existing.isActive = true;
      if (dto.incrementUsage) {
        existing.usageCount = (existing.usageCount || 0) + 1;
      }
      await existing.save();
      return {
        id: existing.id,
        text: existing.text,
        usageCount: existing.usageCount || 0,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      };
    }

    const created = await ClinicNote.create({
      text: cleaned,
      usageCount: 1,
      isActive: true,
    });

    return {
      id: created.id,
      text: created.text,
      usageCount: created.usageCount || 1,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  }

  static async updateNote(id: string, dto: { text?: string }) {
    const cleaned = String(dto?.text || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (cleaned.length < 2) return null;

    const updated = await ClinicNote.findByIdAndUpdate(
      id,
      { $set: { text: cleaned, isActive: true } },
      { new: true }
    );
    return updated
      ? {
          id: updated.id,
          text: updated.text,
          usageCount: updated.usageCount || 0,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
        }
      : null;
  }

  static async deleteNote(id: string) {
    await ClinicNote.findByIdAndDelete(id);
    return { success: true };
  }
}
