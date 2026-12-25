"use client";

import Image from "next/image";
import { ChevronDown } from "lucide-react";
import { useLockerRoomContextNavigation } from "@gshl-hooks";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@gshl-ui";

export function TeamHeadingSelect({ name }: { name: string }) {
  const navigation = useLockerRoomContextNavigation(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`View team: ${name}`}
          disabled={!navigation.isReady || !navigation.teamOptions.length}
          className="inline-flex max-w-full items-center gap-1.5 rounded text-left hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-slate-500"
        >
          {name}
          <ChevronDown
            className="size-4 shrink-0 text-slate-500"
            aria-hidden="true"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={5}
        className="z-[70] max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-60 max-w-[calc(100vw-1rem)] overflow-y-auto"
      >
        <DropdownMenuRadioGroup
          aria-label="View team"
          value={navigation.selectedOwnerId ?? ""}
          onValueChange={navigation.selectOwner}
        >
          {[navigation.activeTeams, navigation.inactiveTeams].map(
            (teams, index) => {
              if (!teams.length) return null;
              if (
                ["seasons", "history", "trophy", "recordbook"].includes(
                  navigation.selectedView,
                )
              ) {
                return (
                  <DropdownMenuGroup key={index}>
                    <DropdownMenuLabel className="border-b text-xs text-slate-500">
                      {index === 0 ? "Active owners" : "Former owners"} (
                      {teams.length})
                    </DropdownMenuLabel>
                    {[...teams]
                      .sort(
                        (a, b) =>
                          (a.ownerFirstName ?? "").localeCompare(
                            b.ownerFirstName ?? "",
                          ) ||
                          (a.ownerLastName ?? "").localeCompare(
                            b.ownerLastName ?? "",
                          ),
                      )
                      .map((team) => {
                        const owner = [team.ownerFirstName, team.ownerLastName]
                          .filter(Boolean)
                          .join(" ");
                        return (
                          <DropdownMenuRadioItem
                            key={team.id}
                            value={team.ownerId ?? ""}
                            textValue={owner}
                            className="min-h-10 cursor-pointer gap-2 data-[state=checked]:bg-slate-100"
                          >
                            {team.logoUrl && (
                              <Image
                                src={team.logoUrl}
                                width={24}
                                height={24}
                                alt=""
                                className="size-6 shrink-0 object-contain"
                              />
                            )}
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-medium">
                                {owner}
                              </span>
                              <span className="block truncate text-[11px] text-slate-500">
                                {team.name}
                              </span>
                            </span>
                          </DropdownMenuRadioItem>
                        );
                      })}
                  </DropdownMenuGroup>
                );
              }
              const conferences = [
                ...new Set(teams.map((team) => team.confName ?? "Other teams")),
              ].sort();
              return (
                <div key={index}>
                  {index === 1 && (
                    <DropdownMenuLabel className="border-t text-xs">
                      Inactive owners
                    </DropdownMenuLabel>
                  )}
                  <div className="grid grid-cols-2 gap-1">
                    {conferences.map((conference) => (
                      <DropdownMenuGroup
                        key={conference}
                        aria-label={conference}
                      >
                        <DropdownMenuLabel className="text-center text-xs text-slate-500">
                          {conference}
                        </DropdownMenuLabel>
                        {teams
                          .filter(
                            (team) =>
                              (team.confName ?? "Other teams") === conference,
                          )
                          .map((team) => (
                            <DropdownMenuRadioItem
                              key={team.id}
                              value={team.ownerId ?? ""}
                              textValue={team.name ?? ""}
                              aria-label={team.name ?? "Unnamed team"}
                              title={team.name ?? "Unnamed team"}
                              className="min-h-10 cursor-pointer justify-center px-2 data-[state=checked]:bg-slate-100"
                            >
                              {team.logoUrl ? (
                                <Image
                                  src={team.logoUrl}
                                  alt=""
                                  width={32}
                                  height={32}
                                  className="size-8 object-contain"
                                />
                              ) : (
                                <span className="text-center text-xs">
                                  {team.name ?? "Unnamed team"}
                                </span>
                              )}
                            </DropdownMenuRadioItem>
                          ))}
                      </DropdownMenuGroup>
                    ))}
                  </div>
                </div>
              );
            },
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
