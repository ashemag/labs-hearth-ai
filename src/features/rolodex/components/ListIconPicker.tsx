import data from "@emoji-mart/data";
import Picker from "@emoji-mart/react";

export default function ListIconPicker({ onSelect }: { onSelect: (icon: string) => void }) {
    return (
        <Picker
            data={data}
            onEmojiSelect={({ native }: { native: string }) => onSelect(native)}
            theme="light"
            previewPosition="none"
            skinTonePosition="none"
            dynamicWidth
        />
    );
}
