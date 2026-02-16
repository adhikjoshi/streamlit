/**
 * Copyright (c) Streamlit Inc. (2018-2022) Snowflake Inc. (2022-2026)
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { memo, ReactElement, useCallback, useContext, useState } from "react"

import classNames from "classnames"

import { Block as BlockProto } from "@streamlit/protobuf"

import {
  convertKeyToClassName,
  getKeyFromId,
} from "~lib/components/core/Block/utils"
import { ScriptRunContext } from "~lib/components/core/ScriptRunContext"
import { SquareSkeleton } from "~lib/components/elements/Skeleton/styled-components"
import { DynamicIcon } from "~lib/components/shared/Icon"
import StreamlitMarkdown from "~lib/components/shared/StreamlitMarkdown"
import { useExecuteWhenChanged } from "~lib/hooks/useExecuteWhenChanged"
import { ScriptRunState } from "~lib/ScriptRunState"
import { WidgetStateManager } from "~lib/WidgetStateManager"

import {
  StyledDetails,
  StyledDetailsPanel,
  StyledExpandableContainer,
  StyledSummary,
  StyledSummaryHeading,
  StyledSummaryLabelWrapper,
} from "./styled-components"
import { useDetailsAnimation } from "./useDetailsAnimation"

export interface ExpanderIconProps {
  icon?: string
}

/**
 * Renders an icon for the expander and optionally a user-defined icon.
 *
 * If the icon is "spinner", it will render a spinner icon.
 * If the icon is a valid, user-defined icon, it will render the user-defined icon.
 * Otherwise, it will render nothing.
 *
 * @param {string} icon - The icon to render.
 * @returns {ReactElement}
 */
export const ExpanderIcon = (props: ExpanderIconProps): ReactElement => {
  const { icon } = props

  const statusIconTestIds: Record<string, string> = {
    ":material/check:": "stExpanderIconCheck",
    ":material/error:": "stExpanderIconError",
    spinner: "stExpanderIconSpinner",
  }

  return icon ? (
    <DynamicIcon
      size="lg"
      iconValue={icon}
      testid={statusIconTestIds[icon] || "stExpanderIcon"}
    />
  ) : (
    <></>
  )
}

export interface ExpanderProps {
  element: BlockProto.Expandable
  isStale: boolean
  empty: boolean
  widgetMgr?: WidgetStateManager
  /** Block-level ID for CSS key styling (may be set without widget mode). */
  blockId?: string
  fragmentId?: string
}

const Expander: React.FC<React.PropsWithChildren<ExpanderProps>> = ({
  element,
  isStale,
  empty,
  widgetMgr,
  blockId,
  fragmentId,
  children,
}): ReactElement => {
  const { label, icon } = element
  const [isHovered, setIsHovered] = useState(false)
  const { scriptRunState, scriptRunId } = useContext(ScriptRunContext)

  // element.id is only set when the backend registers the expander as a
  // stateful widget (on_change="rerun"). block.id may still be set for
  // CSS key styling without implying widget mode.
  const widgetId = element.id || undefined
  const isWidget = Boolean(widgetMgr && widgetId)

  // Tracks the scriptRunId at the time the user opened an empty widget
  // expander. Used to derive isLoadingContent: we show the skeleton until
  // content arrives (empty → false) OR a *different* script run completes
  // (meaning the triggered run finished and the expander is genuinely empty).
  const [loadingStartScriptRunId, setLoadingStartScriptRunId] = useState<
    string | null
  >(null)

  // Clear loadingStartScriptRunId once the triggered run completes,
  // so unrelated script runs don't re-activate the skeleton.
  useExecuteWhenChanged(() => {
    if (
      loadingStartScriptRunId !== null &&
      scriptRunState === ScriptRunState.NOT_RUNNING &&
      scriptRunId !== loadingStartScriptRunId
    ) {
      setLoadingStartScriptRunId(null)
    }
  }, [scriptRunState, scriptRunId])

  // Callback to notify backend of toggle (only used in widget mode)
  const handleWidgetToggle = useCallback(
    (newOpen: boolean): void => {
      // Track loading start when opening an empty widget expander.
      // isLoadingContent is derived from this + other state.
      setLoadingStartScriptRunId(newOpen && empty ? scriptRunId : null)

      if (widgetMgr && widgetId) {
        widgetMgr.setBoolValue(
          { id: widgetId },
          newOpen,
          { fromUi: true },
          fragmentId
        )
      }
    },
    [widgetMgr, widgetId, fragmentId, empty, scriptRunId]
  )

  const { isOpen, detailsRef, summaryRef, contentRef, handleToggle } =
    useDetailsAnimation({
      backendExpanded: element.expanded,
      label,
      onToggle: isWidget ? handleWidgetToggle : undefined,
    })

  // Derive loading state from current props and loadingStartScriptRunId.
  // Show a loading skeleton when ALL of the following are true:
  //  1. This is a widget expander (on_change="rerun")
  //  2. The expander is currently open
  //  3. The block has no children yet (content is in-flight)
  //  4. The user initiated the loading (loadingStartScriptRunId is set)
  //  5. The triggered script run hasn't completed yet
  //
  // Note: `scriptRunState` (context) and `empty`/`children` (block-tree
  // props) can commit in separate React render cycles. This means the
  // skeleton may clear (condition 5 fails) one frame before children
  // arrive (condition 3 still true). StyledDetailsPanel's minHeight
  // matches the skeleton height so this gap produces no visible jump.
  //
  // When the script run completes with no content (genuinely empty
  // expander), condition 5 becomes false and the skeleton clears.
  const isLoadingContent =
    isWidget &&
    isOpen &&
    empty &&
    loadingStartScriptRunId !== null &&
    !(
      scriptRunState === ScriptRunState.NOT_RUNNING &&
      scriptRunId !== loadingStartScriptRunId
    )

  // Determine which icon to show
  const showChevron = !icon || isHovered
  const showUserIcon = icon && !isHovered

  const handleMouseEnter = (): void => {
    setIsHovered(true)
  }

  const handleMouseLeave = (): void => {
    setIsHovered(false)
  }

  const userKey = getKeyFromId(blockId)

  return (
    <StyledExpandableContainer
      className={classNames("stExpander", convertKeyToClassName(userKey))}
      data-testid="stExpander"
    >
      <StyledDetails
        isStale={isStale}
        ref={detailsRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <StyledSummary
          onClick={handleToggle}
          ref={summaryRef}
          isStale={isStale}
          expanded={isOpen}
        >
          <StyledSummaryHeading>
            {showChevron && (
              <DynamicIcon
                iconValue={
                  isOpen
                    ? ":material/keyboard_arrow_down:"
                    : ":material/keyboard_arrow_right:"
                }
                size="lg"
              />
            )}
            {showUserIcon && <ExpanderIcon icon={icon} />}

            <StyledSummaryLabelWrapper>
              <StreamlitMarkdown
                source={label}
                allowHTML={false}
                isLabel
                largerLabel
              />
            </StyledSummaryLabelWrapper>
          </StyledSummaryHeading>
        </StyledSummary>
        <StyledDetailsPanel
          data-testid="stExpanderDetails"
          ref={contentRef}
          isWidget={isWidget}
          // Exclude collapsed content from browser find-in-page (Cmd+F) searches.
          // Using "" instead of true for consistent behavior in jsdom tests.
          inert={!isOpen ? "" : undefined}
        >
          {isLoadingContent ? (
            <SquareSkeleton data-testid="stExpanderSkeleton" />
          ) : (
            children
          )}
        </StyledDetailsPanel>
      </StyledDetails>
    </StyledExpandableContainer>
  )
}

export default memo(Expander)
