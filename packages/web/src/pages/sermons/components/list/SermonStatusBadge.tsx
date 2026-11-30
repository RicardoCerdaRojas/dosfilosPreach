import React from 'react';
import { SermonStatusChip } from '@/components/sermons/SermonStatusChip';

/** La lista usa el chip único del sermón (fase 2.5). */
export const SermonStatusBadge: React.FC<{ status: string }> = ({ status }) => <SermonStatusChip status={status} />;
