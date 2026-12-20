import React from 'react'
import { styled } from 'styled-components'

import { useIsDevMode } from '@/lib/hooks/use-is-dev-mode'

const heroIndicesRadiant = [0, 1, 2, 3, 4]
const heroIndicesDire = [5, 6, 7, 8, 9]

const TopHud = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  margin-left: auto;
  margin-right: auto;
  width: 1010px;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 4;
`

const TeamContainer = styled.div`
  display: flex;
  gap: 1px;
`

const TopHudHero = styled.div<{ $isRadiant: boolean; $isDevMode: boolean }>`
  ${({ $isDevMode }) => ($isDevMode ? 'border: 1px solid red;' : '')}
  cursor: pointer;
  height: 40px;
  width: 60px;
  margin: 0 1px;
  transform-origin: center center;
  position: relative;
  transition: 0.05s background ease-out;
  &:hover {
    background: rgba(255, 255, 255, 0.3);
    transition: 0.1s background ease-out;
  }
  ${({ $isRadiant }) => $isRadiant && 'transform: skew(9deg);'}
  ${({ $isRadiant }) => !$isRadiant && 'transform: skew(-9deg);'}
`

const ContentWrap = styled.div`
  width: 1920px;
  height: 1080px;
  position: absolute;
  z-index: 2;
  left: 50%;
  top: 50%;
  overflow: hidden;
  transform: translate(-50%, -50%) scale(var(--overlay-scale, 1));
`

const UltrawideContentWrap = styled.div`
  width: var(--overlay-width, 1920px);
  transform: translate(-50%, -50%) scale(var(--overlay-scale, 1));
  height: 1080px;
  position: absolute;
  z-index: 2;
  left: 50%;
  top: 50%;
  overflow: visible;
`

const Clock = styled.div<{ $isDevMode: boolean }>`
  ${({ $isDevMode }) => ($isDevMode ? 'border: 1px solid red;' : '')}
  width: 205px;
`

export const InGameOutsideCenterV2 = ({ children }: { children: React.ReactNode }) => (
  <div
    style={{
      height: '100%',
      overflow: 'hidden',
      position: 'absolute',
      width: '100%',
    }}
  >
    <UltrawideContentWrap id='main_box'>{children}</UltrawideContentWrap>
  </div>
)

export const InGameV2 = ({ children }: { children: React.ReactNode }) => {
  const isDevMode = useIsDevMode()

  return (
    <div
      style={{
        height: '100%',
        position: 'absolute',
        width: '100%',
      }}
    >
      <ContentWrap id='main_box'>
        <TopHud>
          <TeamContainer>
            {heroIndicesRadiant.map((heroId) => (
              <React.Fragment key={heroId}>
                <TopHudHero $isRadiant $isDevMode={isDevMode} />
              </React.Fragment>
            ))}
          </TeamContainer>

          <Clock $isDevMode={isDevMode} />

          <TeamContainer>
            {heroIndicesDire.map((heroId) => (
              <React.Fragment key={heroId}>
                <TopHudHero $isRadiant={false} $isDevMode={isDevMode} />
              </React.Fragment>
            ))}
          </TeamContainer>
        </TopHud>

        {children}
      </ContentWrap>
    </div>
  )
}
