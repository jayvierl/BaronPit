import { formatGold } from "@/lib/item-presentation";
import { ItemPreview } from "@/components/item-preview";
import type { CardItem } from "@/lib/build-catalog";
import { gameAssetInitials, GameAssetIcon } from "./game-asset-icon";
import styles from "./item-icons.module.css";

export function ItemIcons({
  ids,
  patch,
  details = [],
}: {
  ids: number[];
  patch: string;
  details?: CardItem[];
}) {
  const itemIds = ids.filter((id) => Number.isSafeInteger(id) && id > 0);
  if (itemIds.length === 0) return null;
  return (
    <div className={styles.items} role="group" aria-label="Items">
      {itemIds.map((id, index) => {
        const item = details.find((i) => i.id === id);
        if (!item)
          return (
            <span className="meta" key={index}>
              Unlisted item {id}
            </span>
          );
        const initials = gameAssetInitials(item.name);
        return (
          <ItemPreview
            key={index}
            id={id} name={item.name} details={{effect:item.effect,gold:item.gold,patch}}
            className={styles.item}
            label={`${item.name}, ${formatGold(item.gold)} gold. View item details${initials ? ` · ${initials}` : ""}`}
          >
            <GameAssetIcon
              size={30} name={item.name}
              src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${id}.png`}
            />
          </ItemPreview>
        );
      })}
    </div>
  );
}
