/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Contributeurs (affichage joueur) : personnes décrites par la config remote de l'instance.
 * Lecture seule : disponible même pendant une installation.
 */

import ClearIcon from "@mui/icons-material/Clear";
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

type ContributorItem = InstanceReport["contributors"][number];

const PAGE_SIZE = 24;

const open = (url: string) =>
  window.electron_API.openLink(url).catch(console.error);

const contributorFields = (person: ContributorItem): SearchField[] => [
  { text: person.name ?? "", weight: 2 },
  { text: (person.role ? localized(person.role) : "") ?? "", weight: 1.3 },
  { text: String(person.link ?? ""), weight: 0.75 },
];

export default function InstanceContributorsTab({
  report,
}: {
  report: InstanceReport;
}) {
  const { t } = useTranslation();
  const { actualChannel: channel } = useGames();
  const { contributors } = report;
  const [search, setSearch] = useState("");
  const sortedContributors = useMemo(() => sortByName(contributors, (item) => item.name), [contributors]);
  const filteredContributors = useMemo(() => searchSorted(sortedContributors, search, contributorFields), [sortedContributors, search]);
  const { visible: visibleContributors, page: safePage, pageCount, setPage, listRef } = usePagedList(filteredContributors, PAGE_SIZE, [search, contributors]);

  // Titre stable : évite de faire varier la largeur du titre quand on filtre
  const totalDigits = String(contributors.length).length;
  const paddedFilteredCount = String(filteredContributors.length).padStart(
    totalDigits,
    "\u00A0",
  );
  const titleLabel = t("instance.contributors", {
    count:
      contributors.length === 0
        ? contributors.length
        : `${paddedFilteredCount} / ${contributors.length}`,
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
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {titleLabel}
            </Box>

            {contributors.length > 0 && (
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
                  placeholder={t("instance.searchContributors")}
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
        {contributors.length === 0 ? (
          <SettingsBox warn={false}>
            <Typography color="text.secondary">
              {t("instance.noContributors")}
            </Typography>
          </SettingsBox>
        ) : filteredContributors.length === 0 ? (
          <SettingsBox warn={false}>
            <Typography color="text.secondary">
              {t("instance.noMatchingContributors")}
            </Typography>
          </SettingsBox>
        ) : (
          <SettingsBox warn={false}>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(auto-fill, minmax(220px, 1fr))",
                },
                columnGap: 3,
                rowGap: 2,
                alignItems: "center",
              }}
            >
              {visibleContributors.map((person) => {
                const roleText =
                  (person.role ? localized(person.role) : "") ?? "";

                return (
                  <Box
                    key={person.name}
                    sx={{
                      display: "flex",
                      gap: 1.5,
                      alignItems: "center",
                      minWidth: 0, // Indispensable pour que l'ellipsis fonctionne dans une grid
                    }}
                  >
                    <Avatar
                      src={person.avatar || undefined}
                      alt={person.name}
                      slotProps={{
                        img: { loading: "lazy", decoding: "async" },
                      }}
                      sx={{ width: 36, height: 36, flexShrink: 0 }}
                    />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      {person.link ? (
                        <Link
                          component="button"
                          type="button"
                          underline="hover"
                          onClick={() => open(person.link as string)}
                          sx={{
                            display: "block",
                            maxWidth: "100%",
                            textAlign: "left",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            fontWeight: 500,
                          }}
                        >
                          {person.name}
                        </Link>
                      ) : (
                        <Typography noWrap sx={{ fontWeight: 500 }}>
                          {person.name}
                        </Typography>
                      )}
                      {roleText && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          noWrap
                          sx={{ display: "block" }}
                        >
                          {roleText}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </SettingsBox>
        )}
      </Box>
    </Box>
  );
}
