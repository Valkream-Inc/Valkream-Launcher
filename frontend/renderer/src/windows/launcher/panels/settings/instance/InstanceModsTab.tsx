/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Mods (affichage joueur) : mods décrits par la config remote de l'instance.
 * Lecture seule : disponible même pendant une installation (voir l'onglet Debug pour le détail technique).
 */

import ClearIcon from "@mui/icons-material/Clear";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import SearchIcon from "@mui/icons-material/Search";
import {
  Avatar,
  Box,
  IconButton,
  InputAdornment,
  Link,
  Pagination,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { InstanceReport } from "@shared/types";

import { useGames } from "@/src/windows/launcher/context/games.context";
import { localized } from "../../../../../i18n";
import { searchSorted, sortByName, type SearchField } from "@/src/utils/search";
import { usePagedList } from "@/src/utils/use-paged-list";
import SettingsBox from "../component/settings-box/settings-box";
import SettingsTitle from "../component/settings-title/settings-title";

type ModItem = InstanceReport["mods"][number];

const PAGE_SIZE = 10;

const open = (url: string) =>
  window.electron_API.openLink(url).catch(console.error);

const modFields = (mod: ModItem): SearchField[] => [
  { text: mod.name ?? "", weight: 2 },
  { text: String(mod.id ?? ""), weight: 1.2 },
  { text: (mod.description ? localized(mod.description) : "") ?? "", weight: 0.75 },
];

export default function InstanceModsTab({
  report,
}: {
  report: InstanceReport;
}) {
  const { t } = useTranslation();
  const { actualChannel: channel } = useGames();
  const { mods } = report;
  const [search, setSearch] = useState("");
  const sortedMods = useMemo(() => sortByName(mods, (item) => item.name), [mods]);
  const filteredMods = useMemo(() => searchSorted(sortedMods, search, modFields), [sortedMods, search]);
  const { visible: visibleMods, page: safePage, pageCount, setPage, listRef } = usePagedList(filteredMods, PAGE_SIZE, [search, mods]);

  // Titre stable : évite de faire varier la largeur du titre quand on filtre
  const totalDigits = String(mods.length).length;
  const paddedFilteredCount = String(filteredMods.length).padStart(
    totalDigits,
    "\u00A0",
  );
  const titleLabel = t("instance.mods", {
    count:
      mods.length == 0
        ? mods.length
        : `${paddedFilteredCount} / ${mods.length}`,
  });

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Box
        sx={{
          flexShrink: 0,
          width: "100%",
          overflowY: "hidden",
          scrollbarGutter: "stable",
        }}
      >
        <SettingsTitle
          warn={false}
          scope="game"
          scopeDetail={channel !== "stable" ? channel : undefined}
        >
          <Stack
            direction="row"
            useFlexGap
            spacing={1.5}
            sx={{
              width: "100%",
              minHeight: 40,
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              rowGap: 1,
              minWidth: 0,
            }}
          >
            <Box
              component="span"
              sx={{
                lineHeight: 1.2,
                minWidth: 0,
                flex: "1 1 auto",
                overflowWrap: "anywhere",
              }}
            >
              {titleLabel}
            </Box>

            {mods.length > 0 && (
              <Stack
                direction="row"
                useFlexGap
                spacing={1.5}
                sx={{
                  alignItems: "center",
                  justifyContent: "flex-end",
                  flexWrap: "wrap",
                  rowGap: 1,
                  flex: "0 1 auto",
                  maxWidth: "100%",
                  minWidth: 0,
                }}
              >
                <Pagination
                  size="small"
                  count={pageCount}
                  page={safePage}
                  onChange={(_event, value) => setPage(value)}
                  siblingCount={0}
                  boundaryCount={1}
                  sx={{
                    minHeight: 32,
                    display: "flex",
                    alignItems: "center",
                    visibility: pageCount > 1 ? "visible" : "hidden",
                  }}
                />

                <TextField
                  size="small"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("instance.searchMods")}
                  sx={{
                    width: { xs: "100%", sm: 220, md: 240 },
                    flex: "1 1 160px",
                    maxWidth: { sm: 240 },
                    "& .MuiInputBase-root": {
                      height: 36,
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" color="action" />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <InputAdornment
                          position="end"
                          sx={{
                            visibility: search ? "visible" : "hidden",
                          }}
                        >
                          <IconButton
                            size="small"
                            aria-label={t("instance.clearSearch")}
                            onClick={() => setSearch("")}
                            edge="end"
                            tabIndex={search ? 0 : -1}
                          >
                            <ClearIcon fontSize="small" />
                          </IconButton>
                        </InputAdornment>
                      ),
                    },
                  }}
                />
              </Stack>
            )}
          </Stack>
        </SettingsTitle>
      </Box>

      <Box
        ref={listRef}
        sx={{
          flex: 1,
          flexGrow: 1,
          minHeight: 0,
          overflowY: "auto",
          scrollbarGutter: "stable",
          width: "100%",
        }}
      >
        {mods.length === 0 ? (
          <SettingsBox warn={false}>
            <Typography color="text.secondary">
              {t("instance.noMods")}
            </Typography>
          </SettingsBox>
        ) : filteredMods.length === 0 ? (
          <SettingsBox warn={false}>
            <Typography color="text.secondary">
              {t("instance.noMatchingMods")}
            </Typography>
          </SettingsBox>
        ) : (
          visibleMods.map((mod) => {
            const desc = mod.description ? localized(mod.description) : "";

            return (
              <SettingsBox key={mod.id ?? mod.name} warn={false}>
                <Box
                  sx={{
                    display: "flex",
                    gap: 2,
                    alignItems: "flex-start",
                    py: 0.5,
                    transition: "transform 140ms ease, opacity 140ms ease",
                    "&:hover": {
                      transform: "translateX(2px)",
                    },
                  }}
                >
                  <Avatar
                    variant="rounded"
                    src={mod.icon || undefined}
                    alt={mod.name}
                    slotProps={{
                      img: { loading: "lazy", decoding: "async" },
                    }}
                    sx={{
                      width: 56,
                      height: 56,
                      flexShrink: 0,
                      fontWeight: 700,
                      bgcolor: "action.selected",
                      color: "text.primary",
                      borderRadius: 1.5,
                    }}
                  >
                    {!mod.icon ? mod.name.slice(0, 2).toUpperCase() : null}
                  </Avatar>

                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      variant="subtitle1"
                      sx={{
                        fontWeight: 700,
                        lineHeight: 1.3,
                        wordBreak: "break-word",
                      }}
                    >
                      {mod.name}
                    </Typography>

                    {desc && (
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          mt: 0.5,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {desc}
                      </Typography>
                    )}

                    {mod.link && (
                      <Link
                        component="button"
                        type="button"
                        underline="hover"
                        onClick={() => open(mod.link as string)}
                        sx={{
                          mt: 0.75,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 0.5,
                          fontSize: "0.8125rem",
                          fontWeight: 600,
                        }}
                      >
                        {t("instance.seePage")}
                        <OpenInNewIcon sx={{ fontSize: 14 }} />
                      </Link>
                    )}
                  </Box>
                </Box>
              </SettingsBox>
            );
          })
        )}
      </Box>
    </Box>
  );
}
