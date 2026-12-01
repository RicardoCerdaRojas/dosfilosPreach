
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TagInput } from './tag-input';
import { useTranslation } from 'react-i18next';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Settings } from 'lucide-react';

interface SermonSettingsSheetProps {
  authorName: string;
  setAuthorName: (value: string) => void;
  tags: string[];
  setTags: (value: string[]) => void;
  status: 'working' | 'draft' | 'published' | 'archived';
  setStatus: (value: 'working' | 'draft' | 'published' | 'archived') => void;
  /**
   * Los estados que se pueden elegir: el guardado y los que permite la tabla
   * de transiciones del dominio. Con uno solo (un sermón nuevo) no hay selector.
   */
  statusOptions: ReadonlyArray<'working' | 'draft' | 'published' | 'archived'>;
  loading: boolean;
}

export function SermonSettingsSheet({
  authorName,
  setAuthorName,
  tags,
  setTags,
  status,
  setStatus,
  statusOptions,
  loading,
}: SermonSettingsSheetProps) {
  const { t } = useTranslation('sermonDetail');

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" title={t('form.sermonDetails')}>
          <Settings className="h-5 w-5 text-muted-foreground" />
        </Button>
      </SheetTrigger>
      <SheetContent className="w-[400px] sm:w-[540px] flex flex-col p-0 h-full">
        <SheetHeader className="px-6 py-4 border-b">
          <SheetTitle>{t('form.sermonDetails')}</SheetTitle>
          <SheetDescription>
            Configura los detalles y metadatos de tu sermón.
          </SheetDescription>
        </SheetHeader>
        
        <ScrollArea className="flex-1">
          <div className="p-6 space-y-6">
            {/* Status */}
            {statusOptions.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="status">{t('form.status')}</Label>
              <Select
                value={status}
                onValueChange={(value: any) => setStatus(value)}
                disabled={loading}
              >
                <SelectTrigger id="status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((s) => (
                    <SelectItem key={s} value={s}>{t(`status.${s === 'working' ? 'draft' : s}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            )}

            {/* La categoría de valores fijos se quitó (D3, fase 6.5): sus valores pasan a etiquetas. */}
            {/* Author Name */}
            <div className="space-y-2">
              <Label htmlFor="authorName">{t('form.author')}</Label>
              <Input
                id="authorName"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder={t('form.authorPlaceholder')}
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                {t('form.authorHelp')}
              </p>
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <Label>{t('form.tags')}</Label>
              <TagInput
                tags={tags}
                onChange={setTags}
                placeholder={t('form.tagsPlaceholder')}
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                {t('form.tagsHelp')}
              </p>
            </div>
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
    );
}
